import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import { fillPrompts } from '../src/lib/prompts.js';
import { parseResumeText } from '../src/lib/parser.js';
import { readFileSync } from 'node:fs';

test('chooses a custom dropdown option from the resume country', async () => {
  const { document } = parseHTML(`<!doctype html><form>
    <div data-automation-id="formField-country">
      <label data-automation-id="formField-label">Country*</label>
      <div><button id="country" type="button" aria-haspopup="listbox">Please Select</button></div>
    </div>
  </form>`);
  const button = document.querySelector('#country');
  button.addEventListener('click', () => {
    const option = document.createElement('div');
    option.setAttribute('role', 'option');
    option.textContent = 'United States of America';
    document.body.appendChild(option);
  });
  const profile = parseResumeText(readFileSync(new URL('../samples/mina-ellison.txt', import.meta.url), 'utf8'));
  const report = await fillPrompts(document, profile, {});
  assert.equal(report[0].status, 'filled');
  assert.match(report[0].label, /country/i);
});
