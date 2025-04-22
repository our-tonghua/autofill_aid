import { parseResumeText } from '../src/lib/parser.js';
import { reportLine, scanRoot } from '../src/lib/scan.js';
import { applyScan } from '../src/lib/fill.js';
import { assignFiles } from '../src/lib/resume-file.js';

const response = await fetch('/samples/mina-ellison.txt');
const text = await response.text();
const profile = parseResumeText(text);
profile.workAuthorization = 'Yes';
const resumeFile = new File([text], 'mina-ellison.txt', { type: 'text/plain' });

const form = document.querySelector('#application');
const log = document.querySelector('#log');

function snapshot() {
  return [...form.querySelectorAll('input, textarea, select')].map((element) => ({
    element,
    value: element.type === 'radio' || element.type === 'checkbox' ? element.checked : element.value
  }));
}

let initial = snapshot();

document.querySelector('#fill').addEventListener('click', () => {
  const results = scanRoot(form, profile);
  const report = applyScan(results, { overwrite: document.querySelector('#overwrite').checked }, {
    root: form,
    file: resumeFile
  });
  const lines = report.map((item) => `${item.status.padEnd(12)} ${item.label}`);
  const chosen = document.querySelector('#resume').files?.[0]?.name || 'no resume file';
  const cover = document.querySelector('#cover').files?.length ? 'cover letter was filled' : 'cover letter left empty';
  log.textContent = `${reportLine(report, profile.fullName)}\nResume upload: ${chosen}\n${cover}\n\n${lines.join('\n')}`;
});

document.querySelector('#clear').addEventListener('click', () => {
  for (const item of initial) {
    if (item.element.type === 'file') assignFiles(item.element, []);
    else if (item.element.type === 'radio' || item.element.type === 'checkbox') item.element.checked = item.value;
    else item.element.value = item.value;
    item.element.classList.remove('application-desk-filled', 'application-desk-ai');
  }
  log.textContent = 'Cleared back to the original form.';
});
