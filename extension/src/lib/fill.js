import { bestOption, isBlankValue, matchDescriptor } from './matcher.js';
import { acceptAllows, assignFiles, pickResumeInput } from './resume-file.js';
import { clip, uid } from './util.js';

const batches = [];

function fire(element) {
  const view = element.ownerDocument?.defaultView;
  for (const type of ['input', 'change']) {
    const constructors = type === 'input'
      ? [view?.InputEvent, view?.Event, globalThis.Event]
      : [view?.Event, globalThis.Event];
    for (const Ctor of constructors) {
      if (typeof Ctor !== 'function') continue;
      try {
        element.dispatchEvent(new Ctor(type, { bubbles: true }));
        break;
      } catch {
        /* A foreign Event object cannot be dispatched in some embedded documents. */
      }
    }
  }
}

function setValue(element, value) {
  const prototype = Object.getPrototypeOf(element);
  const description = Object.getOwnPropertyDescriptor(prototype, 'value')
    || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(prototype) || {}, 'value');
  try {
    if (description?.set) description.set.call(element, value);
    else element.value = value;
  } catch {
    try { element.value = value; } catch { /* Selecting the option already recorded the choice. */ }
  }
  fire(element);
}

function mark(elements, source) {
  const className = source === 'ai' ? 'application-desk-ai' : 'application-desk-filled';
  for (const element of elements) {
    element.classList?.remove('application-desk-filled', 'application-desk-ai');
    element.classList?.add(className);
  }
}

function unmark(elements) {
  for (const element of elements || []) {
    element.classList?.remove('application-desk-filled', 'application-desk-ai');
  }
}

function limit(item, value) {
  const max = item.descriptor.maxLength;
  return clip(value, max > 0 ? max : 0);
}

function snapshot(item) {
  const element = item.elements[0];
  if (item.descriptor.tag === 'radio') {
    const checked = item.elements.find((radio) => radio.checked);
    return checked ? checked.value : '';
  }
  if (item.descriptor.tag === 'contenteditable') return element.textContent || '';
  return element.value || '';
}

function restore(item, previous) {
  const element = item.elements[0];
  if (item.kind === 'file') {
    assignFiles(element, previous || []);
    fire(element);
    return;
  }
  if (item.descriptor.tag === 'radio') {
    for (const radio of item.elements) radio.checked = radio.value === previous;
    if (previous) fire(item.elements.find((radio) => radio.checked) || element);
    return;
  }
  if (item.descriptor.tag === 'contenteditable') {
    element.textContent = previous;
    fire(element);
    return;
  }
  setValue(element, previous);
}

export function checkpoint() {
  batches.push([]);
}

export function undoLastBatch() {
  const batch = batches.pop();
  if (!batch) return 0;
  for (let index = batch.length - 1; index >= 0; index -= 1) {
    restore(batch[index].item, batch[index].previous);
    unmark(batch[index].item.elements);
  }
  return batch.length;
}

export function writeControl(item, rawValue, source = 'profile') {
  const value = limit(item, rawValue);
  if (!value) return false;
  const element = item.elements[0];
  if (!element) return false;
  const previous = snapshot(item);
  let wrote = false;
  if (item.descriptor.tag === 'select') {
    const picked = bestOption(item.descriptor.options, value, { key: item.match?.key, country: item.match?.country });
    if (!picked) return false;
    const option = [...element.options].find((candidate) => candidate.value === picked.value && (candidate.textContent || '').trim() === picked.label)
      || [...element.options].find((candidate) => candidate.value === picked.value);
    if (!option) return false;
    option.selected = true;
    setValue(element, option.value);
    wrote = true;
  } else if (item.descriptor.tag === 'radio') {
    const picked = bestOption(item.descriptor.options, value, { key: item.match?.key, country: item.match?.country });
    if (!picked) return false;
    const index = item.descriptor.options.indexOf(picked);
    const radio = item.elements[index];
    if (!radio) return false;
    for (const candidate of item.elements) candidate.checked = false;
    radio.checked = true;
    fire(radio);
    wrote = true;
  } else if (item.descriptor.tag === 'contenteditable') {
    element.textContent = value;
    fire(element);
    wrote = true;
  } else {
    setValue(element, value);
    wrote = true;
  }
  if (!wrote) return false;
  mark(item.elements, source);
  const batch = batches[batches.length - 1];
  if (batch) batch.push({ item, previous });
  return true;
}

function rememberFile(input, previous) {
  mark([input], 'profile');
  const entry = { item: { kind: 'file', elements: [input] }, previous };
  const batch = batches[batches.length - 1];
  if (batch) batch.push(entry);
  else batches.push([entry]);
}

export function rememberFileUndo(input, previous = []) {
  if (!input) return;
  rememberFile(input, previous);
}

export function applyResumeFile(root, file, settings = {}) {
  const input = pickResumeInput(root);
  if (!input) return { report: [] };
  const label = 'Resume file';
  if (!file) return { report: [{ status: 'file-missing', label, id: input.id || '' }] };
  if (!acceptAllows(input.getAttribute?.('accept') || '', file)) {
    return { report: [{ status: 'file-type', label, id: input.id || '' }] };
  }
  const existing = typeof input.files?.length === 'number' ? input.files.length : 0;
  if (existing && !settings.overwrite) return { report: [{ status: 'kept', label, id: input.id || '' }] };
  const previous = existing ? [...input.files] : [];
  if (!assignFiles(input, [file])) {
    const token = uid();
    input.setAttribute('data-desk-file-target', token);
    return { report: [], fileToken: token, previous };
  }
  fire(input);
  rememberFile(input, previous);
  return { report: [{ status: 'filled', label, id: input.id || '', source: 'profile' }] };
}

export function applyScan(results, settings = {}, extra = null) {
  checkpoint();
  const report = [];
  for (const item of results) {
    const label = item.descriptor.label || item.descriptor.name || 'Field';
    const proposed = String(item.match?.value || '').trim();
    const current = String(item.descriptor.currentValue || '').trim();
    if (item.match?.needsAI && !proposed) {
      report.push({ status: 'needs-ai', label, id: item.id });
      continue;
    }
    if (!proposed) {
      report.push({ status: 'empty', label, id: item.id });
      continue;
    }
    if (current && !isBlankValue(current) && !settings.overwrite) {
      report.push({ status: 'kept', label, id: item.id });
      continue;
    }
    const ok = writeControl(item, proposed, item.match?.source || 'profile');
    report.push({
      status: ok ? 'filled' : 'needs-ai',
      label,
      id: item.id,
      source: item.match?.source || 'profile'
    });
  }
  if (extra?.root) {
    const fileResult = applyResumeFile(extra.root, extra.file || null, settings);
    report.push(...(fileResult.report || []));
    if (fileResult.fileToken) {
      report.fileToken = fileResult.fileToken;
      report.filePrevious = fileResult.previous || [];
    }
  }
  return report;
}

export function applyAssignments(results, assignments = []) {
  checkpoint();
  const byId = new Map(results.map((item) => [item.id, item]));
  const report = [];
  for (const assignment of assignments) {
    const item = byId.get(assignment.id);
    if (!item) continue;
    const value = String(assignment.value || '').trim();
    if (!value) continue;
    const current = String(item.descriptor.currentValue || '').trim();
    if (current && assignment.respectExisting) {
      report.push({ status: 'kept', label: item.descriptor.label, id: item.id });
      continue;
    }
    const ok = writeControl(item, value, assignment.source || 'ai');
    report.push({
      status: ok ? 'filled' : 'unsupported',
      label: item.descriptor.label || 'Field',
      id: item.id,
      source: assignment.source || 'ai'
    });
  }
  return report;
}

export function rematch(item, profile) {
  item.match = matchDescriptor(item.descriptor, profile);
  return item;
}
