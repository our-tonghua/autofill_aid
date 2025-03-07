import { bestOption, isBlankValue, matchDescriptor } from './matcher.js';
import { describeLabel } from './scan.js';

function textOf(node) {
  return String(node?.innerText || node?.textContent || '').replace(/\s+/g, ' ').trim();
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(read, timeout = 1200) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const found = read();
    if (found) return found;
    await wait(40);
  }
  return null;
}

function setNative(element, value) {
  const prototype = Object.getPrototypeOf(element);
  const description = Object.getOwnPropertyDescriptor(prototype, 'value')
    || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(prototype) || {}, 'value');
  if (description?.set) description.set.call(element, value);
  else element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

function optionNodes(doc) {
  return [...(doc?.querySelectorAll?.('[role="option"], [data-automation-id="promptOption"]') || [])]
    .filter((node) => !node.closest?.('[data-application-desk]'));
}

export function collectPrompts(root) {
  if (!root?.querySelectorAll) return [];
  const found = [];
  root.querySelectorAll('[aria-haspopup="listbox"], [role="combobox"], [data-automation-id="selectWidget"]').forEach((element) => {
    if (element.closest?.('[data-application-desk]')) return;
    if (element.disabled || element.tagName === 'SELECT' || element.tagName === 'INPUT') return;
    const field = element.closest?.('[data-automation-id^="formField"]') || element.parentElement;
    if (field?.querySelector?.('select')) return;
    const label = describeLabel(element);
    if (!label) return;
    found.push({ element, label, current: textOf(element) });
  });
  return found;
}

export async function choosePrompt(element, value, hint = {}) {
  const doc = element.ownerDocument;
  element.click();
  await waitFor(() => optionNodes(doc).length || doc?.querySelector?.('[data-automation-id="searchBox"]'));
  const search = doc?.querySelector?.('[data-automation-id="searchBox"]');
  if (search && !optionNodes(doc).length) {
    setNative(search, value);
    await waitFor(() => optionNodes(doc).length);
  }
  const options = optionNodes(doc).map((node) => ({
    value: node.getAttribute?.('data-value') || textOf(node),
    label: textOf(node),
    element: node
  }));
  const picked = bestOption(options, value, hint);
  if (!picked?.element) {
    doc?.dispatchEvent?.(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return false;
  }
  picked.element.click();
  return true;
}

export async function fillPrompts(root, profile, settings = {}) {
  const report = [];
  for (const prompt of collectPrompts(root)) {
    const current = isBlankValue(prompt.current) ? '' : prompt.current;
    const match = matchDescriptor({
      tag: 'select',
      type: 'select',
      label: prompt.label,
      name: '',
      id: prompt.element.id || '',
      placeholder: '',
      autocomplete: '',
      options: [],
      currentValue: current,
      multiline: false
    }, profile);
    const value = String(match.value || '').trim();
    if (!value) {
      if (match.needsAI) report.push({ status: 'needs-ai', label: prompt.label });
      continue;
    }
    if (current && !settings.overwrite) {
      report.push({ status: 'kept', label: prompt.label });
      continue;
    }
    const ok = await choosePrompt(prompt.element, value, { key: match.key, country: match.country || value });
    if (ok) prompt.element.classList?.add('application-desk-filled');
    report.push({ status: ok ? 'filled' : 'empty', label: prompt.label });
  }
  return report;
}
