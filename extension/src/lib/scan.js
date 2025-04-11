import { applyAssignments, applyScan, writeControl } from './fill.js';
import { isBlankValue, matchDescriptor } from './matcher.js';
import { emptyProfile } from './profile.js';

const SKIP_TYPES = new Set(['hidden', 'password', 'file', 'submit', 'button', 'reset', 'image', 'color', 'range', 'checkbox', 'search']);
const SENSITIVE = /\b(password|passwd|csrf|authenticity token|otp|one[- ]time|pin code|\bssn\b|social security|credit card|card number|\bcvv\b|\bcvc\b|routing number)\b/i;

let sequence = 0;
const scopeToken = Math.random().toString(36).slice(2, 8);

function textOf(node) {
  if (!node) return '';
  return String(node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim();
}

function isHidden(element) {
  if (!element || element.disabled) return true;
  const type = (element.getAttribute?.('type') || '').toLowerCase();
  if (type === 'hidden') return true;
  if (element.getAttribute?.('aria-hidden') === 'true') return true;
  try {
    const style = element.ownerDocument?.defaultView?.getComputedStyle?.(element);
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return true;
  } catch {
    /* Linked documents without a layout engine still expose the fields. */
  }
  return false;
}

function labelForId(doc, id) {
  if (!doc || !id) return '';
  try {
    const escaped = globalThis.CSS?.escape ? CSS.escape(id) : String(id).replace(/"/g, '');
    return textOf(doc.querySelector(`label[for="${escaped}"]`));
  } catch {
    return '';
  }
}

function isLabelNode(node) {
  return node?.tagName === 'LABEL' || node?.tagName === 'LEGEND' || node?.classList?.contains('label')
    || node?.getAttribute?.('data-automation-id') === 'formField-label';
}

function controlCount(node) {
  if (!node?.querySelectorAll) return 0;
  return node.querySelectorAll('input:not([type="hidden"]), select, textarea, [aria-haspopup="listbox"], [role="combobox"]').length;
}

function nearbyLabel(element) {
  const previous = element.previousElementSibling;
  if (previous && !previous.querySelector?.('input, textarea, select')) {
    const text = textOf(previous);
    if (text && text.length < 180) return text;
  }
  let parent = element.parentElement;
  for (let depth = 0; parent && depth < 7; depth += 1, parent = parent.parentElement) {
    if (parent.tagName === 'BODY' || parent.tagName === 'FORM' || parent.tagName === 'HTML') break;
    if (controlCount(parent) !== 1) continue;
    const labels = [...parent.children].filter((child) => isLabelNode(child) && !child.contains(element));
    if (labels.length === 1) {
      const text = textOf(labels[0]);
      if (text && text.length < 220) return text;
    }
    const sibling = parent.previousElementSibling;
    if (sibling && controlCount(sibling) === 0) {
      const text = textOf(sibling);
      if (text && text.length < 160) return text;
    }
  }
  return '';
}

export function describeLabel(element) {
  const bits = [];
  const labelledBy = element.getAttribute?.('aria-labelledby');
  if (labelledBy) {
    for (const id of labelledBy.split(/\s+/)) bits.push(textOf(element.ownerDocument?.getElementById(id)));
  }
  bits.push(element.getAttribute?.('aria-label') || '');
  bits.push(labelForId(element.ownerDocument, element.id));
  const wrapping = element.closest?.('label');
  if (wrapping) bits.push(textOf(wrapping));
  bits.push(nearbyLabel(element));
  const seen = new Set();
  const parts = [];
  for (const bit of bits) {
    const text = String(bit || '').replace(/\s+/g, ' ').trim();
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    parts.push(text);
  }
  return parts.join(' ').slice(0, 400);
}

function baseDescriptor(element, type) {
  const autocomplete = (element.getAttribute?.('autocomplete') || '').trim().toLowerCase().split(/\s+/).pop() || '';
  return {
    tag: 'input',
    type,
    label: describeLabel(element),
    name: element.getAttribute?.('name') || '',
    id: element.id || '',
    placeholder: element.getAttribute?.('placeholder') || '',
    autocomplete: autocomplete === 'off' ? '' : autocomplete,
    options: [],
    currentValue: '',
    multiline: false,
    maxLength: typeof element.maxLength === 'number' && element.maxLength > 0 ? element.maxLength : null
  };
}

function sensitive(descriptor) {
  return SENSITIVE.test(`${descriptor.label} ${descriptor.name} ${descriptor.id} ${descriptor.placeholder}`);
}

function describeControl(element) {
  if (!element || element.tagName === 'BODY' || element.tagName === 'HTML') return null;
  const tag = element.tagName;
  const type = (element.getAttribute?.('type') || (tag === 'TEXTAREA' ? 'textarea' : tag === 'SELECT' ? 'select' : 'text')).toLowerCase();
  if (tag === 'INPUT' && SKIP_TYPES.has(type)) return null;
  if (element.disabled || element.readOnly) return null;
  if (isHidden(element)) return null;
  const descriptor = baseDescriptor(element, type);
  if (sensitive(descriptor)) return null;
  if (tag === 'SELECT') {
    descriptor.tag = 'select';
    descriptor.options = [...(element.options || [])].map((option) => ({
      value: option.value,
      label: String(option.textContent || '').trim()
    }));
    const selected = element.selectedOptions?.[0] || [...(element.options || [])].find((option) => option.selected);
    const selectedText = String(selected?.textContent || element.value || '').trim();
    descriptor.currentValue = isBlankValue(selectedText) ? '' : selectedText;
  } else if (tag === 'TEXTAREA' || element.isContentEditable || element.getAttribute?.('contenteditable') === 'true') {
    descriptor.tag = tag === 'TEXTAREA' ? 'textarea' : 'contenteditable';
    descriptor.multiline = true;
    descriptor.currentValue = String(element.value ?? element.textContent ?? '').trim();
  } else {
    descriptor.tag = 'input';
    descriptor.currentValue = element.value || '';
  }
  if (!descriptor.label && !descriptor.name && !descriptor.id && !descriptor.placeholder && !descriptor.autocomplete) return null;
  return { descriptor, elements: [element] };
}

function describeRadio(radios) {
  const usable = radios.filter((radio) => !radio.disabled && !isHidden(radio));
  if (!usable.length) return null;
  const legend = textOf(usable[0].closest?.('fieldset')?.querySelector('legend'));
  const options = usable.map((radio) => ({
    value: radio.value,
    label: textOf(radio.closest?.('label')) || radio.value || ''
  }));
  const descriptor = {
    ...baseDescriptor(usable[0], 'radio'),
    tag: 'radio',
    label: legend || describeLabel(usable[0]),
    options,
    multiline: false
  };
  if (sensitive(descriptor)) return null;
  const checked = usable.find((radio) => radio.checked);
  descriptor.currentValue = checked ? (textOf(checked.closest?.('label')) || checked.value || '') : '';
  return { descriptor, elements: usable };
}

function walkFields(root, visit) {
  if (!root?.querySelectorAll) return;
  root.querySelectorAll('input, textarea, select, [contenteditable="true"]').forEach((element) => {
    if (element.closest?.('[data-application-desk]')) return;
    visit(element);
  });
  root.querySelectorAll('*').forEach((element) => {
    if (element.shadowRoot) walkFields(element.shadowRoot, visit);
  });
}

export function scanRoot(root, profile = emptyProfile()) {
  const controls = [];
  const radios = new Map();
  const scopes = new WeakMap();
  let scopeSequence = 0;
  walkFields(root, (element) => {
    if ((element.getAttribute?.('type') || '').toLowerCase() === 'radio') {
      const scope = element.closest?.('fieldset') || element.form || root;
      if (!scopes.has(scope)) scopes.set(scope, `s${scopeSequence += 1}`);
      const key = `${scopes.get(scope)}:${element.name || element.id || `solo-${radios.size}`}`;
      if (!radios.has(key)) radios.set(key, []);
      radios.get(key).push(element);
      return;
    }
    const described = describeControl(element);
    if (described) controls.push(described);
  });
  for (const group of radios.values()) {
    const described = describeRadio(group);
    if (described) controls.push(described);
  }
  return controls.map((item) => ({
    ...item,
    id: `${scopeToken}-${sequence += 1}`,
    match: matchDescriptor(item.descriptor, profile || emptyProfile())
  }));
}

export function summarize(item) {
  return {
    id: item.id,
    label: item.descriptor.label || item.descriptor.placeholder || item.descriptor.name || 'Untitled field',
    tag: item.descriptor.tag,
    type: item.descriptor.type || '',
    currentValue: String(item.descriptor.currentValue || '').slice(0, 500),
    proposed: String(item.match?.value || '').slice(0, 2000),
    source: item.match?.source || null,
    needsAI: Boolean(item.match?.needsAI),
    confidence: item.match?.confidence || 0,
    options: (item.descriptor.options || []).map((option) => option.label).filter(Boolean).slice(0, 15),
    maxLength: item.descriptor.maxLength || null
  };
}

export function readPageContext(doc = globalThis.document) {
  const heading = doc?.querySelector?.('h1');
  let host = '';
  try {
    host = doc?.location?.host || globalThis.location?.host || '';
  } catch {
    host = '';
  }
  return {
    title: String(doc?.title || '').slice(0, 180),
    heading: textOf(heading).slice(0, 180),
    host
  };
}

export function summarizeReport(report = []) {
  const count = (status) => report.filter((item) => item.status === status).length;
  const filled = count('filled');
  const kept = count('kept');
  const needsAI = count('needs-ai');
  const unsupported = count('unsupported');
  const fileMissing = count('file-missing');
  const fileType = count('file-type');
  const parts = [];
  if (filled) parts.push(`Filled ${filled}`);
  if (kept) parts.push(`${kept} already had answers`);
  if (needsAI) parts.push(`${needsAI} can be drafted`);
  if (fileMissing) parts.push('No original resume file is stored');
  if (fileType) parts.push('The stored resume is not an accepted file type');
  if (!report.length) {
    return { filled, kept, needsAI, unsupported, text: 'No form fields found on this page.' };
  }
  if (!parts.length && unsupported) parts.push('Those controls could not be set');
  if (!parts.length) {
    return { filled, kept, needsAI, unsupported, text: 'Nothing on this page matched the resume.' };
  }
  return { filled, kept, needsAI, unsupported, text: parts.join(' · ') };
}

export function reportLine(report, name) {
  const summary = summarizeReport(report);
  if (name && (summary.filled || summary.needsAI)) return `${summary.text} for ${name}.`;
  return summary.text.endsWith('.') ? summary.text : `${summary.text}.`;
}

export { applyAssignments, applyScan, writeControl };
