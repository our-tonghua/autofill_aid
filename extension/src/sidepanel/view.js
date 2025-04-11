import { roleLine } from '../lib/profile.js';
import { MODEL_SUGGESTIONS, PROVIDERS } from '../lib/storage.js';
import { FOLDER_COLORS, MARK, esc, formatSize, initials, safeColor } from '../lib/util.js';

function field(label, bind, value, options = {}) {
  const kind = options.kind ? ` data-kind="${options.kind}"` : '';
  if (options.area) {
    return `<label class="field"><span>${esc(label)}</span><textarea data-bind="${esc(bind)}"${kind} rows="${options.rows || 3}">${esc(value || '')}</textarea></label>`;
  }
  return `<label class="field"><span>${esc(label)}</span><input data-bind="${esc(bind)}"${kind} type="${options.type || 'text'}" value="${esc(value || '')}"></label>`;
}

function resumeCards(state, ui) {
  const query = ui.query.trim().toLowerCase();
  const resumes = state.resumes.filter((resume) => {
    if (resume.folderId !== ui.folderId) return false;
    if (!query) return true;
    const profile = resume.profile;
    const blob = [
      profile.fullName, profile.email, profile.location, profile.headline, resume.fileName,
      ...(profile.experience || []).map((job) => `${job.company} ${job.title}`)
    ].join(' ').toLowerCase();
    return blob.includes(query);
  });
  if (!resumes.length) {
    return `<p class="empty">${query ? 'No resume in this folder matches that search.' : 'This folder is empty. Drop a resume here, or load the two sample people.'}</p>`;
  }
  return resumes.map((resume) => {
    const profile = resume.profile;
    const active = resume.id === state.activeResumeId;
    const color = safeColor(state.folders.find((folder) => folder.id === resume.folderId)?.color);
    return `<article class="resume ${active ? 'is-active' : ''}">
      <div class="avatar" style="background:${color}">${esc(initials(profile.fullName || resume.fileName))}</div>
      <div class="resume-body">
        <div class="resume-row">
          <button class="linkish" type="button" data-action="open" data-id="${esc(resume.id)}">${esc(profile.fullName || resume.fileName)}</button>
          ${active ? '<span class="badge">In use</span>' : `<button class="tiny" type="button" data-action="activate" data-id="${esc(resume.id)}">Use</button>`}
        </div>
        <p>${esc(roleLine(profile) || 'No role parsed yet')}</p>
        <p class="muted">${esc([profile.email, profile.location, resume.sourceFile ? 'Original file kept' : ''].filter(Boolean).join(' · ') || resume.fileName)}</p>
      </div>
    </article>`;
  }).join('');
}

export function headerHtml(state, ui) {
  const resume = state.resumes.find((item) => item.id === state.activeResumeId);
  const name = resume?.profile.fullName || 'No resume selected';
  const detail = resume ? roleLine(resume.profile) : 'Create a folder, then add a resume.';
  const views = [
    ['library', 'Library'],
    ['questions', 'This page'],
    ['settings', 'Settings']
  ];
  return `<header class="top">
    <div class="brand">
      <span class="logo">${MARK}</span>
      <div>
        <p class="eyebrow">Application desk</p>
        <h1>${esc(name)}</h1>
        <p class="muted">${esc(detail)}</p>
      </div>
    </div>
    <nav class="nav" aria-label="Sections">
      ${views.map(([view, label]) => `<button type="button" data-action="goto" data-view="${view}" ${ui.view === view ? 'aria-current="page"' : ''}>${label}</button>`).join('')}
    </nav>
    <button class="btn primary" type="button" data-action="fill" ${ui.busy ? 'disabled' : ''}>Fill this page</button>
  </header>`;
}

export function libraryHtml(state, ui) {
  const folder = state.folders.find((item) => item.id === ui.folderId) || state.folders[0];
  const tabs = state.folders.map((item) => `<button type="button" class="tab ${item.id === folder?.id ? 'is-on' : ''}" data-action="folder" data-id="${esc(item.id)}" role="tab" aria-selected="${item.id === folder?.id}">
      <i style="background:${safeColor(item.color)}"></i>${esc(item.name)}
    </button>`).join('');
  const creator = ui.creatingFolder
    ? `<form class="inline" data-action="create-folder"><input id="new-folder-name" placeholder="Person's name" aria-label="Folder name"><button class="tiny" type="submit">Add</button></form>`
    : `<button class="tab add" type="button" data-action="new-folder">New folder</button>`;
  const renaming = ui.renaming
    ? `<form class="inline" data-action="save-folder"><input id="folder-name-input" value="${esc(folder?.name || '')}" aria-label="Rename folder"><button class="tiny" type="submit">Save</button></form>`
    : `<button class="tiny" type="button" data-action="rename-folder">Rename</button>`;
  return `<section class="library">
    <div class="tabs" role="tablist">${tabs}${creator}</div>
    <div class="folder-tools">
      <span class="muted">${state.resumes.filter((resume) => resume.folderId === folder?.id).length} in this folder</span>
      ${renaming}
      ${ui.confirm === 'folder'
        ? `<span class="confirm">Delete this folder? Resumes move to another folder. <button class="tiny danger" type="button" data-action="confirm-delete-folder">Delete</button> <button class="tiny" type="button" data-action="cancel-confirm">Cancel</button></span>`
        : `<button class="tiny" type="button" data-action="delete-folder">Delete</button>`}
      <span class="swatches">${FOLDER_COLORS.map((color) => `<button type="button" class="swatch ${safeColor(folder?.color) === color ? 'is-on' : ''}" style="background:${color}" data-action="color" data-color="${color}" aria-label="Use color ${color}"></button>`).join('')}</span>
    </div>
    <label class="search"><span class="sr">Search this folder</span><input id="search" type="search" placeholder="Search name, company, email" value="${esc(ui.query)}"></label>
    <div id="resume-list">${resumeCards(state, ui)}</div>
    <label class="drop" id="drop">
      <input id="resume-file" class="file-input" type="file" accept=".pdf,.docx,.txt,.md,text/plain,application/pdf" multiple>
      <strong>Drop resumes here</strong>
      <span>PDF, DOCX, or TXT. Keep one person in each folder.</span>
    </label>
    <div class="row">
      <button class="btn" type="button" data-action="load-samples">Load sample people</button>
      <button class="btn" type="button" data-action="blank">Blank profile</button>
    </div>
    <details class="paste">
      <summary>Paste resume text</summary>
      <textarea id="paste" rows="6" placeholder="Paste a resume if the PDF is a scan"></textarea>
      <button class="btn" type="button" data-action="save-paste">Create profile from text</button>
    </details>
  </section>`;
}

function jobCard(job, index) {
  return `<article class="block">
    <div class="resume-row"><h3>Role ${index + 1}</h3><button class="tiny" type="button" data-action="remove-experience" data-index="${index}">Remove</button></div>
    <div class="grid">
      ${field('Title', `experience.${index}.title`, job.title)}
      ${field('Company', `experience.${index}.company`, job.company)}
      ${field('Location', `experience.${index}.location`, job.location)}
      ${field('Start', `experience.${index}.start`, job.start)}
      ${field('End', `experience.${index}.end`, job.end)}
    </div>
    <label class="check"><input type="checkbox" data-bind="experience.${index}.current" data-kind="bool" ${job.current ? 'checked' : ''}> Current role</label>
    ${field('Bullets', `experience.${index}.bullets`, (job.bullets || []).join('\n'), { area: true, kind: 'lines', rows: 4 })}
  </article>`;
}

function schoolCard(school, index) {
  return `<article class="block">
    <div class="resume-row"><h3>School ${index + 1}</h3><button class="tiny" type="button" data-action="remove-education" data-index="${index}">Remove</button></div>
    <div class="grid">
      ${field('School', `education.${index}.school`, school.school)}
      ${field('Degree', `education.${index}.degree`, school.degree)}
      ${field('Field', `education.${index}.field`, school.field)}
      ${field('Start', `education.${index}.start`, school.start)}
      ${field('End', `education.${index}.end`, school.end)}
      ${field('GPA', `education.${index}.gpa`, school.gpa)}
    </div>
  </article>`;
}

export function editorHtml(state, resume, ui) {
  const profile = resume.profile;
  const folderOptions = state.folders.map((folder) => `<option value="${esc(folder.id)}" ${folder.id === resume.folderId ? 'selected' : ''}>${esc(folder.name)}</option>`).join('');
  const skills = (profile.skills || []).map((skill, index) => `<button class="chip" type="button" data-action="remove-skill" data-index="${index}">${esc(skill)} <span aria-hidden="true">×</span></button>`).join('');
  return `<section class="editor">
    <div class="resume-row">
      <button class="tiny" type="button" data-action="goto" data-view="library">Back to library</button>
      ${resume.id === state.activeResumeId ? '<span class="badge">In use</span>' : `<button class="btn" type="button" data-action="activate" data-id="${esc(resume.id)}">Use for applications</button>`}
    </div>
    <p class="muted">${esc(resume.fileName)} · parsed ${esc(resume.parser || 'locally')}</p>
    <section class="block">
      <h2>Original file</h2>
      <p>${resume.sourceFile
        ? `${esc(resume.sourceFile.name)} · ${esc(formatSize(resume.sourceFile.size))}. This file is kept on this computer and placed in the application’s resume field when you fill.`
        : 'No original file is stored. A pasted or typed profile can fill text fields, but it cannot be uploaded.'}</p>
      <div class="row">
        ${resume.sourceFile ? '<button class="btn" type="button" data-action="download-file">Download</button>' : ''}
        <label class="btn file-label">${resume.sourceFile ? 'Replace original file' : 'Attach original file'}<input id="original-file" class="file-input" type="file" accept=".pdf,.docx,.txt,.md,.rtf,application/pdf,text/plain"></label>
      </div>
    </section>
    <label class="field"><span>Folder</span><select data-folder-move>${folderOptions}</select></label>
    <div class="grid">
      ${field('Full name', 'fullName', profile.fullName)}
      ${field('Headline', 'headline', profile.headline)}
      ${field('First name', 'firstName', profile.firstName)}
      ${field('Last name', 'lastName', profile.lastName)}
      ${field('Email', 'email', profile.email, { type: 'email' })}
      ${field('Phone', 'phone', profile.phone, { type: 'tel' })}
      ${field('Extension', 'phoneExtension', profile.phoneExtension)}
      ${field('Location', 'location', profile.location)}
      ${field('City', 'city', profile.city)}
      ${field('State', 'state', profile.state)}
      ${field('Postal code', 'postalCode', profile.postalCode)}
      ${field('Country', 'country', profile.country)}
      ${field('LinkedIn', 'linkedin', profile.linkedin, { type: 'url' })}
      ${field('GitHub', 'github', profile.github, { type: 'url' })}
      ${field('Website', 'website', profile.website, { type: 'url' })}
    </div>
    ${field('Summary', 'summary', profile.summary, { area: true, rows: 5 })}
    <h2>Skills</h2>
    <div class="chips">${skills}<input id="skill-input" placeholder="Add a skill and press Enter" aria-label="Add a skill"></div>
    <div class="resume-row"><h2>Experience</h2><button class="tiny" type="button" data-action="add-experience">Add role</button></div>
    ${(profile.experience || []).map(jobCard).join('') || '<p class="empty">No roles yet.</p>'}
    <div class="resume-row"><h2>Education</h2><button class="tiny" type="button" data-action="add-education">Add school</button></div>
    ${(profile.education || []).map(schoolCard).join('') || '<p class="empty">No schools yet.</p>'}
    ${field('Languages', 'languages', (profile.languages || []).join('\n'), { area: true, kind: 'lines', rows: 2 })}
    ${field('Certifications', 'certifications', (profile.certifications || []).join('\n'), { area: true, kind: 'lines', rows: 3 })}
    <h2>Answers you reuse</h2>
    <p class="muted">Stored replies fill matching questions without calling an AI. Example: “Are you authorized to work in the United States?” → Yes.</p>
    <div class="grid">
      ${field('Work authorization', 'workAuthorization', profile.workAuthorization)}
      ${field('Need sponsorship?', 'sponsorshipNeeded', profile.sponsorshipNeeded)}
      ${field('Willing to relocate', 'willingToRelocate', profile.willingToRelocate)}
      ${field('Desired salary', 'desiredSalary', profile.desiredSalary)}
      ${field('Earliest start', 'earliestStart', profile.earliestStart)}
    </div>
    ${(profile.savedAnswers || []).map((answer, index) => `<article class="block">
      <div class="resume-row"><h3>Saved answer</h3><button class="tiny" type="button" data-action="remove-answer" data-index="${index}">Remove</button></div>
      ${field('Question', `savedAnswers.${index}.question`, answer.question)}
      ${field('Answer', `savedAnswers.${index}.answer`, answer.answer, { area: true, rows: 3 })}
    </article>`).join('')}
    <button class="btn" type="button" data-action="add-answer">Add a saved answer</button>
    <details class="paste">
      <summary>Resume text</summary>
      <textarea data-raw="1" rows="8">${esc(resume.rawText || '')}</textarea>
      <div class="row">
        <button class="btn" type="button" data-action="reparse">Replace profile from this text</button>
        <button class="btn" type="button" data-action="refine" ${state.settings.apiKey ? '' : 'disabled'}>Improve parse with AI</button>
      </div>
    </details>
    ${ui.confirm === resume.id
    ? `<div class="danger-zone"><span class="confirm">Delete this resume?</span> <button class="tiny danger" type="button" data-action="confirm-delete-resume">Delete</button> <button class="tiny" type="button" data-action="cancel-confirm">Cancel</button></div>`
    : `<div class="danger-zone"><button class="tiny danger" type="button" data-action="delete-resume">Delete resume</button></div>`}
  </section>`;
}

export function questionsHtml(state, ui) {
  const resume = state.resumes.find((item) => item.id === state.activeResumeId);
  if (!resume) return '<section class="panel-block"><p class="empty">Choose a resume in the library before scanning a page.</p></section>';
  const fields = ui.fields || [];
  if (!fields.length) {
    return `<section class="panel-block">
      <h2>This page</h2>
      <p>Scan the open application. Direct fields can be filled from <strong>${esc(resume.profile.fullName || 'the selected resume')}</strong>. The stored resume file is uploaded into a resume field. Written questions stay empty until you draft them.</p>
      <button class="btn primary" type="button" data-action="scan" ${ui.busy ? 'disabled' : ''}>Scan this page</button>
      <p class="status">${esc(ui.message || '')}</p>
    </section>`;
  }
  const direct = fields.filter((item) => !item.needsAI);
  const open = fields.filter((item) => item.needsAI);
  const row = (item) => `<label class="check field-row">
      <input type="checkbox" data-check-id="${esc(item.id)}" ${ui.checked?.has(item.id) ? 'checked' : ''}>
      <span><strong>${esc(item.label)}</strong><em>${esc(item.proposed || item.currentValue || 'Empty')}</em></span>
    </label>`;
  const drafts = open.map((item) => {
    const draft = (ui.drafts || []).find((entry) => entry.id === item.id);
    return `<article class="block">
      <label class="check"><input type="checkbox" data-check-id="${esc(item.id)}" ${ui.checked?.has(item.id) ? 'checked' : ''}> <strong>${esc(item.label)}</strong></label>
      <textarea data-draft-id="${esc(item.id)}" rows="4">${esc(draft?.answer || '')}</textarea>
      <p class="muted">${draft ? `${esc(draft.confidence)} confidence` : 'Not drafted yet'}${item.options?.length ? ` · options: ${esc(item.options.join(', '))}` : ''}</p>
    </article>`;
  }).join('');
  return `<section class="panel-block">
    <div class="resume-row"><h2>This page</h2><button class="tiny" type="button" data-action="scan">Scan again</button></div>
    <p class="muted">${esc(ui.page?.heading || ui.page?.title || 'Application')}</p>
    <h3>From the resume</h3>
    ${direct.length ? direct.map(row).join('') : '<p class="empty">No direct fields matched.</p>'}
    <h3>Written answers</h3>
    ${open.length ? drafts : '<p class="empty">No open questions found.</p>'}
    <div class="row">
      <button class="btn" type="button" data-action="draft" ${ui.busy ? 'disabled' : ''}>Draft with AI</button>
      <button class="btn primary" type="button" data-action="apply" ${ui.busy ? 'disabled' : ''}>Fill selected</button>
      <button class="tiny" type="button" data-action="undo">Undo</button>
    </div>
    <p class="status">${esc(ui.message || '')}</p>
  </section>`;
}

export function settingsHtml(state, ui, hiddenHosts) {
  const settings = state.settings;
  const provider = PROVIDERS[settings.provider] || PROVIDERS.openai;
  const models = (MODEL_SUGGESTIONS[settings.provider] || []).map((model) => `<option value="${esc(model)}"></option>`).join('');
  return `<section class="panel-block">
    <h2>AI for hard questions</h2>
    <p>Profile fill works with no key. A key is used only when you draft an answer or improve a parse. It stays in this browser profile.</p>
    <div class="providers">
      ${Object.entries(PROVIDERS).map(([id, item]) => `<label class="provider ${settings.provider === id ? 'is-on' : ''}"><input type="radio" name="provider" value="${id}" ${settings.provider === id ? 'checked' : ''}> ${esc(item.label)}</label>`).join('')}
    </div>
    <p class="muted">${esc(provider.hint)}</p>
    <label class="field"><span>Model</span><input data-setting="model" list="models" value="${esc(settings.model)}"><datalist id="models">${models}</datalist></label>
    ${settings.provider === 'compatible' ? fieldSetting('Base URL', 'baseUrl', settings.baseUrl) : ''}
    <label class="field"><span>API key</span><input data-setting="apiKey" type="${ui.revealKey ? 'text' : 'password'}" value="${esc(settings.apiKey)}" autocomplete="off" placeholder="${settings.provider === 'anthropic' ? 'sk-ant-...' : 'sk-...'}"></label>
    <div class="row">
      <button class="tiny" type="button" data-action="toggle-key">${ui.revealKey ? 'Hide key' : 'Show key'}</button>
      <button class="btn" type="button" data-action="test-ai" ${ui.busy ? 'disabled' : ''}>Test connection</button>
    </div>
    <p class="status">${esc(ui.message || '')}</p>
    <h2>Filling</h2>
    <label class="check"><input data-setting="overwrite" type="checkbox" ${settings.overwrite ? 'checked' : ''}> Replace answers already on the page</label>
    <label class="check"><input data-setting="showButton" type="checkbox" ${settings.showButton !== false ? 'checked' : ''}> Show the Desk button on websites</label>
    <p class="muted">Shortcut: ${esc(ui.shortcut || 'Set Alt+Shift+F in chrome://extensions/shortcuts')}</p>
    <h2>Library backup</h2>
    <div class="row">
      <button class="btn" type="button" data-action="export">Export library</button>
      <label class="btn file-label">Import<input id="import-file" class="file-input" type="file" accept="application/json,.json"></label>
    </div>
    <p class="muted">The export contains resume text and contact details. It does not contain the API key.</p>
    ${hiddenHosts.length ? `<h2>Hidden sites</h2>${hiddenHosts.map((host) => `<div class="resume-row"><span>${esc(host)}</span><button class="tiny" type="button" data-action="unhide" data-host="${esc(host)}">Show button</button></div>`).join('')}` : ''}
    <h2>What stays put</h2>
    <ul class="notes">
      <li>Resumes live in this browser, not on a server of ours.</li>
      <li>Resume text is sent to the provider above only after you click a draft or improve-parse button.</li>
      <li>Consent checkboxes, passwords, and payment fields are left alone.</li>
      <li>Drafts are highlighted in orange so you can read them before you submit.</li>
    </ul>
  </section>`;
}

function fieldSetting(label, key, value) {
  return `<label class="field"><span>${esc(label)}</span><input data-setting="${esc(key)}" value="${esc(value || '')}"></label>`;
}

export function mainHtml(state, ui, hiddenHosts) {
  if (ui.view === 'settings') return settingsHtml(state, ui, hiddenHosts);
  if (ui.view === 'questions') return questionsHtml(state, ui);
  if (ui.view === 'editor') {
    const resume = state.resumes.find((item) => item.id === ui.resumeId);
    if (!resume) return libraryHtml(state, ui);
    return editorHtml(state, resume, ui);
  }
  return libraryHtml(state, ui);
}

export { resumeCards };
