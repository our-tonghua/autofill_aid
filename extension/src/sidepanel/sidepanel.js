import { extractResumeText } from '../lib/extract.js';
import { base64ToBytes, bytesToBase64, deleteResumeFile, fileFromRecord, loadResumeFile, mimeForName, saveResumeFile } from '../lib/files.js';
import { parseResumeText } from '../lib/parser.js';
import { installPreviewChrome } from '../lib/preview-chrome.js';
import {
  blankAnswer, blankEducation, blankJob, emptyProfile, mergeRefined, sanitizeProfile
} from '../lib/profile.js';
import { PROVIDERS, loadHidden, loadState, saveState } from '../lib/storage.js';
import { FOLDER_COLORS, niceError, safeColor, uid } from '../lib/util.js';
import { headerHtml, mainHtml, resumeCards } from './view.js';

installPreviewChrome();

const ui = {
  view: 'library',
  folderId: null,
  resumeId: null,
  query: '',
  creatingFolder: false,
  renaming: false,
  confirm: '',
  busy: '',
  message: '',
  fields: [],
  drafts: [],
  checked: new Set(),
  token: '',
  page: null,
  revealKey: false,
  shortcut: 'Alt+Shift+F',
  hiddenHosts: []
};

let state = null;
let saveTimer = 0;

const KEEP_ON_REPARSE = ['savedAnswers', 'workAuthorization', 'sponsorshipNeeded', 'willingToRelocate', 'desiredSalary', 'earliestStart'];

function toast(message) {
  const el = document.querySelector('#toast');
  if (!el) return;
  el.hidden = !message;
  el.textContent = message || '';
  clearTimeout(toast.timer);
  if (message) toast.timer = setTimeout(() => { el.hidden = true; }, 3600);
}

function render() {
  document.querySelector('#top').innerHTML = headerHtml(state, ui);
  document.querySelector('#main').innerHTML = mainHtml(state, ui, ui.hiddenHosts);
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { flushSave(); }, 250);
}

async function flushSave() {
  clearTimeout(saveTimer);
  if (state) await saveState(state);
}

function editing() {
  return state.resumes.find((resume) => resume.id === ui.resumeId) || null;
}

function setBind(resume, path, value, kind) {
  const parts = path.split('.');
  let target = resume.profile;
  for (let index = 0; index < parts.length - 1; index += 1) {
    target = target?.[parts[index]];
    if (target == null) return;
  }
  const last = parts[parts.length - 1];
  if (kind === 'lines') target[last] = String(value).split('\n').map((line) => line.replace(/^[-•*]\s*/, ''));
  else if (kind === 'bool') target[last] = Boolean(value);
  else target[last] = value;
}

function addResume({ fileName, rawText, parser }) {
  const resume = {
    id: uid(),
    folderId: ui.folderId || state.folders[0].id,
    fileName,
    rawText,
    uploadedAt: Date.now(),
    parser,
    profile: parser === 'manual' ? emptyProfile() : parseResumeText(rawText)
  };
  state.resumes.push(resume);
  state.activeResumeId = resume.id;
  ui.resumeId = resume.id;
  return resume;
}

function applyProvider(next) {
  const previous = PROVIDERS[state.settings.provider];
  const upcoming = PROVIDERS[next];
  if (!upcoming) return;
  if (!state.settings.model || state.settings.model === previous?.model) state.settings.model = upcoming.model;
  if (!state.settings.baseUrl || state.settings.baseUrl === previous?.baseUrl) state.settings.baseUrl = upcoming.baseUrl;
  state.settings.provider = next;
}

async function ask(message) {
  await flushSave();
  return chrome.runtime.sendMessage(message);
}

async function addFiles(files) {
  if (!files?.length || ui.busy) return;
  ui.busy = 'reading';
  toast(files.length > 1 ? `Reading ${files.length} resumes…` : 'Reading resume…');
  const errors = [];
  let added = 0;
  for (const file of files) {
    try {
      const rawText = await extractResumeText(file);
      const resume = addResume({ fileName: file.name, rawText, parser: 'local' });
      try {
        resume.sourceFile = await saveResumeFile(resume.id, file);
      } catch (error) {
        errors.push(`${file.name}: parsed, but the original file could not be stored. ${niceError(error)}`);
      }
      added += 1;
    } catch (error) {
      errors.push(`${file.name}: ${niceError(error)}`);
    }
  }
  ui.busy = '';
  if (added === 1 && !errors.length) ui.view = 'editor';
  await flushSave();
  render();
  toast(errors[0] || `Added ${added} resume${added === 1 ? '' : 's'}.`);
}

function createFolder(name) {
  const folder = {
    id: uid(),
    name: name.trim() || 'New folder',
    color: FOLDER_COLORS[state.folders.length % FOLDER_COLORS.length],
    createdAt: Date.now()
  };
  state.folders.push(folder);
  ui.folderId = folder.id;
  ui.creatingFolder = false;
  ui.query = '';
}

async function loadSamples() {
  const specs = [
    ['samples/mina-ellison.txt', 'Mina Ellison', '#c2410c'],
    ['samples/arthur-okonkwo.txt', 'Arthur Okonkwo', '#1d5c45']
  ];
  for (const [path, name, color] of specs) {
    const fileName = path.split('/').pop();
    if (state.resumes.some((resume) => resume.fileName === fileName)) continue;
    const response = await fetch(chrome.runtime.getURL(path));
    if (!response.ok) throw new Error('Sample resumes are missing from the extension folder.');
    const rawText = await response.text();
    const folder = { id: uid(), name, color, createdAt: Date.now() };
    state.folders.push(folder);
    ui.folderId = folder.id;
    const resume = addResume({ fileName, rawText, parser: 'local' });
    const sample = new File([rawText], fileName, { type: 'text/plain' });
    resume.sourceFile = await saveResumeFile(resume.id, sample);
  }
  const used = new Set(state.resumes.map((resume) => resume.folderId));
  const kept = state.folders.filter((folder) => used.has(folder.id) || !folder.isDefault);
  if (kept.length) state.folders = kept;
}

function selectChecks(fields, drafts) {
  const checked = new Set();
  for (const field of fields) {
    if (!field.needsAI && field.proposed && (!field.currentValue || state.settings.overwrite)) checked.add(field.id);
  }
  for (const draft of drafts) if (draft.answer) checked.add(draft.id);
  return checked;
}

async function onClick(event) {
  const trigger = event.target.closest('[data-action]');
  if (!trigger) return;
  const action = trigger.dataset.action;
  if (action === 'goto') {
    ui.view = trigger.dataset.view;
    ui.confirm = '';
    render();
    return;
  }
  if (action === 'folder') {
    ui.folderId = trigger.dataset.id;
    ui.renaming = false;
    ui.confirm = '';
    render();
    return;
  }
  if (action === 'new-folder') {
    ui.creatingFolder = true;
    render();
    document.querySelector('#new-folder-name')?.focus();
    return;
  }
  if (action === 'rename-folder') {
    ui.renaming = true;
    render();
    document.querySelector('#folder-name-input')?.focus();
    return;
  }
  if (action === 'color') {
    const folder = state.folders.find((item) => item.id === ui.folderId);
    if (folder) folder.color = safeColor(trigger.dataset.color);
    scheduleSave();
    render();
    return;
  }
  if (action === 'delete-folder') {
    if (state.folders.length < 2) { toast('Keep at least one folder.'); return; }
    ui.confirm = 'folder';
    render();
    return;
  }
  if (action === 'confirm-delete-folder') {
    const fallback = state.folders.find((folder) => folder.id !== ui.folderId);
    for (const resume of state.resumes) if (resume.folderId === ui.folderId) resume.folderId = fallback.id;
    state.folders = state.folders.filter((folder) => folder.id !== ui.folderId);
    ui.folderId = fallback.id;
    ui.confirm = '';
    await flushSave();
    render();
    return;
  }
  if (action === 'cancel-confirm') {
    ui.confirm = '';
    render();
    return;
  }
  if (action === 'open') {
    ui.resumeId = trigger.dataset.id;
    ui.view = 'editor';
    ui.confirm = '';
    render();
    return;
  }
  if (action === 'activate') {
    state.activeResumeId = trigger.dataset.id;
    await flushSave();
    render();
    toast('This resume will fill applications.');
    return;
  }
  if (action === 'blank') {
    addResume({ fileName: 'Typed in', rawText: '', parser: 'manual' });
    ui.view = 'editor';
    await flushSave();
    render();
    return;
  }
  if (action === 'load-samples') {
    try {
      await loadSamples();
      await flushSave();
      render();
      toast('Mina and Arthur are in their own folders.');
    } catch (error) {
      toast(niceError(error));
    }
    return;
  }
  if (action === 'save-paste') {
    const text = document.querySelector('#paste')?.value || '';
    if (text.trim().length < 10) { toast('Paste a bit more of the resume first.'); return; }
    addResume({ fileName: 'Pasted resume', rawText: text, parser: 'local' });
    ui.view = 'editor';
    await flushSave();
    render();
    return;
  }
  if (action === 'add-experience' || action === 'add-education' || action === 'add-answer') {
    const resume = editing();
    if (!resume) return;
    if (action === 'add-experience') resume.profile.experience.push(blankJob());
    if (action === 'add-education') resume.profile.education.push(blankEducation());
    if (action === 'add-answer') resume.profile.savedAnswers.push(blankAnswer());
    scheduleSave();
    render();
    return;
  }
  if (action === 'remove-experience' || action === 'remove-education' || action === 'remove-answer' || action === 'remove-skill') {
    const resume = editing();
    if (!resume) return;
    const index = Number(trigger.dataset.index);
    const key = action === 'remove-experience' ? 'experience' : action === 'remove-education' ? 'education' : action === 'remove-skill' ? 'skills' : 'savedAnswers';
    resume.profile[key].splice(index, 1);
    scheduleSave();
    render();
    return;
  }
  if (action === 'delete-resume') {
    ui.confirm = editing()?.id || '';
    render();
    return;
  }
  if (action === 'confirm-delete-resume') {
    const id = ui.resumeId;
    await deleteResumeFile(id);
    state.resumes = state.resumes.filter((resume) => resume.id !== id);
    if (state.activeResumeId === id) state.activeResumeId = state.resumes[0]?.id || null;
    ui.view = 'library';
    ui.confirm = '';
    await flushSave();
    render();
    return;
  }
  if (action === 'reparse' || action === 'refine') {
    const resume = editing();
    if (!resume) return;
    if (action === 'reparse') {
      const next = parseResumeText(resume.rawText);
      for (const key of KEEP_ON_REPARSE) next[key] = resume.profile[key];
      resume.profile = next;
      resume.parser = 'local';
      await flushSave();
      render();
      toast('Profile replaced from the text. Saved answers were kept.');
      return;
    }
    ui.busy = 'ai';
    render();
    const response = await ask({ type: 'REFINE', rawText: resume.rawText });
    ui.busy = '';
    if (!response?.ok) toast(response?.error || 'The model could not read that resume.');
    else {
      resume.profile = mergeRefined(resume.profile, response.profile);
      resume.parser = 'ai';
      await flushSave();
      toast('Parse updated. Read the profile before you trust it.');
    }
    render();
    return;
  }
  if (action === 'download-file') {
    const resume = editing();
    const record = resume ? await loadResumeFile(resume.id) : null;
    const file = fileFromRecord(record);
    if (!file) { toast('The original file is no longer stored. Attach it again.'); return; }
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }
  if (action === 'fill') {
    const response = await ask({ type: 'FILL_TAB' });
    toast(response?.error || response?.text || 'Filled.');
    return;
  }
  if (action === 'scan' || action === 'draft') {
    ui.busy = action;
    ui.message = action === 'draft' ? 'Drafting from the resume…' : 'Scanning this page…';
    render();
    const response = await ask({ type: action === 'scan' ? 'SCAN_TAB' : 'PREPARE_DRAFTS' });
    ui.busy = '';
    if (!response?.ok) ui.message = response?.error || 'The page could not be read.';
    else {
      ui.fields = response.fields || [];
      ui.token = response.token || '';
      ui.page = response.page || null;
      ui.drafts = response.drafts || [];
      ui.checked = selectChecks(ui.fields, ui.drafts);
      ui.view = 'questions';
      ui.message = response.note || (ui.drafts.length
        ? 'Review the drafts, then fill selected.'
        : `${ui.fields.length} fields found.`);
    }
    render();
    return;
  }
  if (action === 'apply') {
    const assignments = [];
    for (const field of ui.fields) {
      if (!ui.checked.has(field.id)) continue;
      if (field.needsAI) {
        const draft = ui.drafts.find((item) => item.id === field.id);
        if (draft?.answer.trim()) assignments.push({ id: field.id, value: draft.answer, source: 'ai' });
      } else if (field.proposed) assignments.push({ id: field.id, value: field.proposed, source: field.source || 'profile' });
    }
    const response = await ask({ type: 'APPLY_FIELDS', token: ui.token, assignments });
    ui.message = response?.error || response?.text || 'Nothing selected.';
    render();
    return;
  }
  if (action === 'undo') {
    const response = await ask({ type: 'UNDO_TAB' });
    toast(response?.error || 'Restored the last fill.');
    return;
  }
  if (action === 'toggle-key') {
    ui.revealKey = !ui.revealKey;
    render();
    return;
  }
  if (action === 'test-ai') {
    ui.busy = 'ai';
    ui.message = 'Contacting the provider…';
    render();
    const response = await ask({ type: 'TEST_AI' });
    ui.busy = '';
    ui.message = response?.ok ? response.text : (response?.error || 'Could not connect.');
    render();
    return;
  }
  if (action === 'export') {
    const resumes = [];
    for (const resume of state.resumes) {
      const copy = { ...resume };
      if (resume.sourceFile) {
        const record = await loadResumeFile(resume.id);
        if (record?.bytes) {
          copy.sourceFile = {
            name: record.name,
            type: record.type,
            size: record.size,
            data: bytesToBase64(record.bytes)
          };
        }
      }
      resumes.push(copy);
    }
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      folders: state.folders,
      resumes,
      activeResumeId: state.activeResumeId
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'application-desk.json';
    link.click();
    URL.revokeObjectURL(url);
    return;
  }
  if (action === 'unhide') {
    ui.hiddenHosts = ui.hiddenHosts.filter((host) => host !== trigger.dataset.host);
    await chrome.runtime.sendMessage({ type: 'REMOVE_HIDDEN_HOST', host: trigger.dataset.host });
    render();
  }
}

function onField(event) {
  const target = event.target;
  if (target.id === 'search') {
    ui.query = target.value;
    const list = document.querySelector('#resume-list');
    if (list) list.innerHTML = resumeCards(state, ui);
    return;
  }
  const resume = editing();
  if (target.dataset.bind && resume) {
    setBind(resume, target.dataset.bind, target.type === 'checkbox' ? target.checked : target.value, target.dataset.kind || '');
    scheduleSave();
  } else if (target.dataset.raw && resume) {
    resume.rawText = target.value;
    scheduleSave();
  } else if (target.dataset.setting) {
    state.settings[target.dataset.setting] = target.type === 'checkbox' ? target.checked : target.value;
    scheduleSave();
  } else if (target.dataset.draftId) {
    let draft = ui.drafts.find((item) => item.id === target.dataset.draftId);
    if (!draft) {
      draft = { id: target.dataset.draftId, answer: '', confidence: 'edited' };
      ui.drafts.push(draft);
    }
    draft.answer = target.value;
  }
}

document.body.addEventListener('click', (event) => {
  onClick(event).catch((error) => toast(niceError(error)));
});
document.body.addEventListener('input', onField);
document.body.addEventListener('change', (event) => {
  const target = event.target;
  if (target.id === 'resume-file') {
    const files = [...target.files];
    target.value = '';
    addFiles(files);
    return;
  }
  if (target.id === 'original-file') {
    const file = target.files?.[0];
    target.value = '';
    const resume = editing();
    if (!file || !resume) return;
    saveResumeFile(resume.id, file).then((meta) => {
      resume.sourceFile = meta;
      if (!resume.fileName || resume.fileName === 'Pasted resume' || resume.fileName === 'Typed in') resume.fileName = file.name;
      return flushSave();
    }).then(() => {
      render();
      toast('Original file stored. It will upload into a resume field.');
    }).catch((error) => toast(niceError(error)));
    return;
  }
  if (target.id === 'import-file') {
    const file = target.files?.[0];
    target.value = '';
    if (file) importLibrary(file);
    return;
  }
  if (target.dataset.folderMove && editing()) {
    editing().folderId = target.value;
    ui.folderId = target.value;
    scheduleSave();
    return;
  }
  if (target.name === 'provider') {
    applyProvider(target.value);
    scheduleSave();
    render();
    return;
  }
  if (target.dataset.checkId) {
    if (target.checked) ui.checked.add(target.dataset.checkId);
    else ui.checked.delete(target.dataset.checkId);
    return;
  }
  onField(event);
});
document.body.addEventListener('submit', (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const input = form.querySelector('input');
  if (form.dataset.action === 'create-folder') createFolder(input.value);
  if (form.dataset.action === 'save-folder') {
    const folder = state.folders.find((item) => item.id === ui.folderId);
    if (folder) folder.name = input.value.trim() || folder.name;
    ui.renaming = false;
  }
  flushSave().then(render);
});
document.body.addEventListener('keydown', (event) => {
  if (event.target.id === 'skill-input' && (event.key === 'Enter' || event.key === ',')) {
    event.preventDefault();
    const resume = editing();
    if (!resume) return;
    for (const part of event.target.value.split(',')) {
      const skill = part.trim();
      if (skill && !resume.profile.skills.some((item) => item.toLowerCase() === skill.toLowerCase())) resume.profile.skills.push(skill);
    }
    event.target.value = '';
    scheduleSave();
    render();
    document.querySelector('#skill-input')?.focus();
  }
});
document.body.addEventListener('dragover', (event) => {
  if (event.target.closest?.('#drop')) event.preventDefault();
});
document.body.addEventListener('drop', (event) => {
  if (!event.target.closest?.('#drop')) return;
  event.preventDefault();
  addFiles([...event.dataTransfer.files]);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushSave();
});

async function importLibrary(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.folders) || !Array.isArray(data.resumes)) throw new Error('That file is not an Application Desk library.');
    const ids = new Map();
    for (const folder of data.folders) {
      const id = uid();
      ids.set(folder.id, id);
      state.folders.push({
        id,
        name: String(folder.name || 'Imported').slice(0, 80),
        color: safeColor(folder.color),
        createdAt: Date.now()
      });
    }
    for (const resume of data.resumes) {
      const id = uid();
      let sourceFile = null;
      if (resume.sourceFile?.data && resume.sourceFile?.name) {
        const bytes = base64ToBytes(resume.sourceFile.data);
        const type = resume.sourceFile.type || mimeForName(resume.sourceFile.name);
        sourceFile = await saveResumeFile(id, new File([bytes], resume.sourceFile.name, { type }));
      }
      state.resumes.push({
        id,
        folderId: ids.get(resume.folderId) || ui.folderId,
        fileName: String(resume.fileName || 'Imported resume').slice(0, 180),
        rawText: String(resume.rawText || '').slice(0, 200000),
        uploadedAt: Date.now(),
        parser: resume.parser || 'local',
        sourceFile,
        profile: sanitizeProfile(resume.profile)
      });
    }
    await flushSave();
    render();
    toast(`Imported ${data.resumes.length} resumes.`);
  } catch (error) {
    toast(niceError(error));
  }
}

async function boot() {
  if (chrome.runtime?.id && !chrome.runtime.preview) document.body.classList.add('in-extension');
  state = await loadState();
  ui.hiddenHosts = await loadHidden();
  const active = state.resumes.find((resume) => resume.id === state.activeResumeId);
  ui.folderId = active?.folderId || state.folders[0].id;
  try {
    const commands = await chrome.commands?.getAll?.();
    const shortcut = commands?.find((command) => command.name === 'fill-page')?.shortcut;
    if (shortcut) ui.shortcut = shortcut;
  } catch { /* The preview has no shortcut settings. */ }
  render();
}

boot().catch((error) => {
  document.querySelector('#main').textContent = niceError(error);
});
