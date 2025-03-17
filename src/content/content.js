import { applyAssignments, applyResumeFile, applyScan, rememberFileUndo, undoLastBatch } from '../lib/fill.js';
import { fillPrompts } from '../lib/prompts.js';
import { readPageContext, reportLine, scanRoot, summarize } from '../lib/scan.js';
import { HIDDEN_KEY, STATE_KEY } from '../lib/storage.js';

if (!globalThis.__APPLICATION_DESK__) {
  globalThis.__APPLICATION_DESK__ = true;
  boot();
}

function boot() {
  let port;
  try {
    port = chrome.runtime.connect({ name: 'desk' });
  } catch {
    return;
  }

  let frameScan = [];
  let scanToken = '';
  let root = null;
  let drafts = [];
  let draftToken = '';
  const pendingFiles = new Map();

  function fileFromPayload(payload) {
    if (!payload?.name || payload.bytes == null) return null;
    try {
      return new File([payload.bytes], payload.name, { type: payload.type || 'application/octet-stream' });
    } catch {
      return null;
    }
  }

  function claimFileToken(report) {
    const fileToken = report?.fileToken || '';
    const previous = report?.filePrevious || [];
    if (report) {
      delete report.fileToken;
      delete report.filePrevious;
    }
    if (fileToken) pendingFiles.set(fileToken, previous);
    return fileToken;
  }

  port.onMessage.addListener((message) => {
    if (message?.type === 'SHOW_REPORT') {
      if (window === window.top) showToast(message.text || '');
      return;
    }
    if (message?.type === 'FILE_DONE' || message?.type === 'FILE_CANCEL') {
      const token = message.token || '';
      const input = token ? document.querySelector(`[data-desk-file-target="${token}"]`) : null;
      const previous = pendingFiles.get(token) || [];
      pendingFiles.delete(token);
      if (input) input.removeAttribute('data-desk-file-target');
      if (message.type === 'FILE_DONE' && input) rememberFileUndo(input, previous);
      return;
    }
    if (message?.type === 'OPEN_DRAFT' && window === window.top) {
      refresh().then(() => {
        const panel = root?.shadowRoot?.querySelector('.panel');
        const pill = root?.shadowRoot?.querySelector('.pill');
        if (panel) panel.hidden = false;
        pill?.setAttribute('aria-expanded', 'true');
        root?.shadowRoot?.querySelector('[data-action="draft"]')?.click();
      });
      return;
    }
    if (!message?.requestId) return;
    handle(message).then((result) => {
      try { port.postMessage({ requestId: message.requestId, ...result }); } catch { /* disconnected */ }
    }).catch((error) => {
      try { port.postMessage({ requestId: message.requestId, error: error.message }); } catch { /* disconnected */ }
    });
  });

  async function handle(message) {
    if (message.type === 'SCAN' || message.type === 'FILL_PROFILE') {
      frameScan = scanRoot(document, message.profile || {});
      scanToken = message.token || '';
      if (message.type === 'SCAN') {
        return {
          fields: frameScan.map(summarize),
          page: window === window.top ? readPageContext(document) : null
        };
      }
      const report = applyScan(frameScan, message.settings || {}, {
        root: document,
        file: fileFromPayload(message.resumeFile)
      });
      const fileToken = claimFileToken(report);
      report.push(...await fillPrompts(document, message.profile || {}, message.settings || {}));
      return { report, fileToken };
    }
    if (message.type === 'APPLY') {
      if (message.token && scanToken && message.token !== scanToken) return { stale: true, report: [] };
      const report = applyAssignments(frameScan, message.assignments || []);
      let fileToken = '';
      if (message.resumeFile) {
        const fileResult = applyResumeFile(document, fileFromPayload(message.resumeFile), message.settings || {});
        report.push(...(fileResult.report || []));
        if (fileResult.fileToken) {
          pendingFiles.set(fileResult.fileToken, fileResult.previous || []);
          fileToken = fileResult.fileToken;
        }
      }
      return { report, fileToken };
    }
    if (message.type === 'UNDO') {
      undoLastBatch();
      return { ok: true };
    }
    return {};
  }

  async function readPrefs() {
    const bag = await chrome.storage.local.get([STATE_KEY, HIDDEN_KEY]);
    const state = bag[STATE_KEY];
    const hidden = Array.isArray(bag[HIDDEN_KEY]) ? bag[HIDDEN_KEY] : [];
    const resume = state?.resumes?.find((item) => item.id === state.activeResumeId);
    return {
      show: state?.settings?.showButton !== false && !hidden.includes(location.host),
      name: resume?.profile?.fullName || 'No resume selected'
    };
  }

  function showToast(text) {
    if (!root || !text) return;
    const toast = root.shadowRoot.querySelector('.toast');
    toast.hidden = false;
    toast.textContent = text;
  }

  function setStatus(text) {
    const status = root?.shadowRoot?.querySelector('.status');
    if (status) status.textContent = text || '';
  }

  function renderDrafts() {
    const slot = root?.shadowRoot?.querySelector('.drafts');
    if (!slot) return;
    if (!drafts.length) {
      slot.innerHTML = '';
      return;
    }
    slot.innerHTML = drafts.map((draft) => `
      <label class="draft">
        <span>${escapeHtml(draft.label)}</span>
        <textarea data-draft="${escapeHtml(draft.id)}" rows="3">${escapeHtml(draft.answer)}</textarea>
        <small>${draft.answer ? escapeHtml(draft.confidence) + ' confidence' : 'No grounded answer'}</small>
      </label>
    `).join('') + '<button class="btn primary" data-action="apply-drafts" type="button">Apply drafts</button>';
  }

  function mount(name) {
    const host = document.createElement('div');
    host.setAttribute('data-application-desk', '');
    host.style.cssText = 'position:fixed;z-index:2147483646;right:16px;bottom:16px;';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>${PANEL_CSS}</style>
      <div class="desk">
        <button class="pill" type="button" data-action="toggle" aria-expanded="false">
          <span class="mark" aria-hidden="true"></span>
          Desk
        </button>
        <section class="panel" hidden>
          <header>
            <div>
              <p class="eyebrow">Application desk</p>
              <strong class="who"></strong>
            </div>
            <button class="icon" type="button" data-action="close" aria-label="Close">×</button>
          </header>
          <p class="status"></p>
          <div class="actions">
            <button class="btn primary" type="button" data-action="fill">Fill from resume</button>
            <button class="btn" type="button" data-action="draft">Draft written answers</button>
          </div>
          <div class="drafts"></div>
          <p class="toast" role="status" hidden></p>
          <footer>
            <button type="button" data-action="undo">Undo last fill</button>
            <button type="button" data-action="hide">Hide on this site</button>
            <button type="button" data-action="open">Open desk</button>
          </footer>
        </section>
      </div>
    `;
    shadow.querySelector('.who').textContent = name;
    shadow.addEventListener('click', onClick);
    shadow.addEventListener('input', (event) => {
      const id = event.target?.dataset?.draft;
      if (!id) return;
      const draft = drafts.find((item) => item.id === id);
      if (draft) draft.answer = event.target.value;
    });
    ['click', 'keydown', 'keyup', 'mousedown', 'pointerdown'].forEach((type) => {
      host.addEventListener(type, (event) => event.stopPropagation());
    });
    document.documentElement.appendChild(host);
    return host;
  }

  async function onClick(event) {
    const button = event.target.closest('[data-action]');
    if (!button || !root) return;
    const action = button.dataset.action;
    const panel = root.shadowRoot.querySelector('.panel');
    const pill = root.shadowRoot.querySelector('.pill');
    if (action === 'toggle' || action === 'close') {
      const open = action === 'toggle' ? panel.hidden : false;
      panel.hidden = !open;
      pill.setAttribute('aria-expanded', open ? 'true' : 'false');
      return;
    }
    if (action === 'fill' || action === 'draft' || action === 'apply-drafts' || action === 'undo' || action === 'open') {
      button.disabled = true;
      setStatus(action === 'draft' ? 'Drafting from the resume…' : '');
      try {
        if (action === 'apply-drafts') {
          const assignments = drafts
            .filter((draft) => draft.answer.trim())
            .map((draft) => ({ id: draft.id, value: draft.answer, source: 'ai' }));
          const response = await chrome.runtime.sendMessage({
            type: 'APPLY_FIELDS',
            token: draftToken,
            assignments
          });
          setStatus(response?.error || response?.text || 'Applied.');
          if (response?.ok) drafts = [];
        } else if (action === 'draft') {
          const response = await chrome.runtime.sendMessage({ type: 'PREPARE_DRAFTS' });
          if (!response?.ok) setStatus(response?.error || 'Could not draft answers.');
          else {
            draftToken = response.token;
            drafts = response.drafts || [];
            setStatus(drafts.length
              ? `${response.truncated ? 'Drafted the first 12 questions. ' : ''}Review them before applying.`
              : (response.note || 'No open questions on this page.'));
          }
        } else if (action === 'fill') {
          const response = await chrome.runtime.sendMessage({ type: 'FILL_TAB' });
          setStatus(response?.error || response?.text || '');
        } else if (action === 'undo') {
          const response = await chrome.runtime.sendMessage({ type: 'UNDO_TAB' });
          setStatus(response?.error || 'Restored the last fill.');
        } else if (action === 'open') {
          const response = await chrome.runtime.sendMessage({ type: 'OPEN_DESK' });
          if (!response?.ok) setStatus(response?.error || 'Open Application Desk from the toolbar.');
        }
      } finally {
        button.disabled = false;
        renderDrafts();
      }
      return;
    }
    if (action === 'hide') {
      await chrome.runtime.sendMessage({ type: 'ADD_HIDDEN_HOST', host: location.host });
      root.remove();
      root = null;
    }
  }

  async function refresh() {
    if (window !== window.top) return;
    const prefs = await readPrefs();
    if (!prefs.show) {
      root?.remove();
      root = null;
      return;
    }
    if (!root) root = mount(prefs.name);
    else {
      const who = root.shadowRoot.querySelector('.who');
      if (who) who.textContent = prefs.name;
    }
  }

  chrome.storage.onChanged.addListener(() => { refresh(); });
  refresh();
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

const PANEL_CSS = `
  :host { all: initial; }
  .desk { font: 13px/1.4 "Segoe UI", "Helvetica Neue", sans-serif; color: #1a1714; }
  .pill, .btn, .icon, footer button {
    font: inherit; cursor: pointer;
  }
  .pill {
    display: flex; align-items: center; gap: 8px;
    border: 0; border-radius: 999px; padding: 10px 14px;
    background: #1a1714; color: #f6f1e7;
    box-shadow: 0 10px 30px rgba(28, 25, 21, 0.28);
  }
  .mark {
    width: 16px; height: 18px; border-radius: 2px; background:
      linear-gradient(135deg, transparent 50%, #e25b2a 50%) top right / 7px 7px no-repeat,
      #f6f1e7;
  }
  .panel {
    position: fixed; right: 16px; bottom: 68px; width: min(360px, calc(100vw - 24px));
    max-height: min(540px, calc(100vh - 96px)); overflow: auto;
    background: #f7f4ee; color: #1a1714; border-radius: 18px;
    border: 1px solid rgba(28, 25, 21, 0.14);
    box-shadow: 0 24px 60px rgba(48, 32, 16, 0.2); padding: 14px;
  }
  header { display: flex; justify-content: space-between; gap: 12px; align-items: start; }
  .eyebrow { margin: 0; letter-spacing: 0.14em; text-transform: uppercase; font-size: 10px; color: #6b645b; }
  .who { display: block; font: 600 20px/1.15 Palatino, Georgia, serif; }
  .icon { border: 0; background: transparent; font-size: 22px; line-height: 1; color: #1a1714; }
  .status, .toast { color: #6b645b; min-height: 1.2em; }
  .toast { color: #1d5c45; }
  .actions, footer { display: flex; flex-wrap: wrap; gap: 8px; }
  .btn, footer button {
    border-radius: 999px; border: 1px solid rgba(28, 25, 21, 0.16);
    background: transparent; color: #1a1714; padding: 8px 12px;
  }
  .btn.primary { background: #c2410c; border-color: #c2410c; color: white; }
  .btn:disabled { opacity: 0.6; cursor: wait; }
  .draft { display: flex; flex-direction: column; gap: 4px; margin: 10px 0; }
  textarea {
    width: 100%; box-sizing: border-box; border-radius: 10px; border: 1px solid rgba(28, 25, 21, 0.16);
    background: white; color: #1a1714; font: inherit; padding: 8px;
  }
  small { color: #8a5a12; text-transform: capitalize; }
  footer { margin-top: 8px; }
  footer button { padding: 6px 10px; color: #6b645b; }
`;
