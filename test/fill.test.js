import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import { applyScan, scanRoot } from '../src/lib/scan.js';
import { parseResumeText } from '../src/lib/parser.js';

const html = `<!doctype html><html><body>
  <form id="application">
    <label for="first">First name</label>
    <input id="first" name="firstName" autocomplete="given-name">
    <label for="last">Last name</label>
    <input id="last" name="lastName" autocomplete="family-name">
    <label for="email">Email</label>
    <input id="email" type="email" name="email">
    <label for="phone">Phone</label>
    <input id="phone" type="tel" name="phone">
    <label for="user">Username</label>
    <input id="user" name="username">
    <label for="company">Current company</label>
    <input id="company" name="company">
    <label for="title">Current title</label>
    <input id="title" name="title">
    <label for="years">Years of experience</label>
    <input id="years" name="years">
    <label for="why">Why do you want to work here?</label>
    <textarea id="why"></textarea>
    <label for="terms"><input id="terms" type="checkbox"> I agree to the terms</label>
    <fieldset>
      <legend>Are you authorized to work in the United States?</legend>
      <label><input type="radio" name="auth" value="yes"> Yes</label>
      <label><input type="radio" name="auth" value="no"> No</label>
    </fieldset>
  </form>
</body></html>`;

test('fills profile fields, keeps existing answers, and skips consent boxes', () => {
  const { document } = parseHTML(html);
  const profile = parseResumeText(readFileSync(new URL('../samples/mina-ellison.txt', import.meta.url), 'utf8'));
  profile.workAuthorization = 'Yes';
  document.querySelector('#phone').value = '555-0000';
  const results = scanRoot(document, profile);
  const report = applyScan(results, { overwrite: false });
  assert.equal(document.querySelector('#first').value, 'Mina');
  assert.equal(document.querySelector('#last').value, 'Ellison');
  assert.equal(document.querySelector('#email').value, 'mina.ellison@example.com');
  assert.equal(document.querySelector('#phone').value, '555-0000');
  assert.equal(document.querySelector('#user').value, '');
  assert.equal(document.querySelector('#company').value, 'Lumen Ledger');
  assert.equal(document.querySelector('#title').value, 'Staff Software Engineer');
  assert.match(document.querySelector('#years').value, /^\d/);
  assert.equal(document.querySelector('#why').value, '');
  assert.ok(!document.querySelector('#terms').checked);
  assert.equal(document.querySelector('input[value="yes"]').checked, true);
  assert.ok(!document.querySelector('input[value="no"]').checked);
  assert.equal(document.querySelector('#email').classList.contains('application-desk-filled'), true);
  assert.ok(report.some((item) => item.status === 'needs-ai' && /want to work/i.test(item.label)));
  assert.ok(report.some((item) => item.status === 'kept' && /phone/i.test(item.label)));
  assert.ok(!report.some((item) => /terms/i.test(item.label)));
});

test('fills country, phone code, device, and referral lists', () => {
  const { document } = parseHTML(`<!doctype html><form>
    <div><label>Country*</label><div><div><select id="country"><option>Please Select</option><option value="usa">United States of America</option><option value="ca">Canada</option></select></div></div></div>
    <div><label>Phone Device Type*</label><div><select id="device"><option>Please Select</option><option value="mobile">Mobile</option><option value="landline">Landline</option></select></div></div>
    <div><label>Country Phone Code*</label><div><select id="code"><option>Please Select</option><option value="us">United States of America (+1)</option><option value="ca">Canada (+1)</option></select></div></div>
    <div><label>Phone number*</label><div><div><input id="phone-number"></div></div></div>
    <div><label>Phone Extension</label><div><input id="extension"></div></div>
    <div><label>How did you hear about us?*</label><div><select id="source"><option>Please Select</option><option value="linkedin">LinkedIn</option><option value="site">Company Website</option></select></div></div>
  </form>`);
  const profile = parseResumeText(readFileSync(new URL('../samples/mina-ellison.txt', import.meta.url), 'utf8'));
  profile.phoneExtension = '202';
  applyScan(scanRoot(document, profile), {});
  const chosen = (id) => [...document.querySelector(id).options].find((option) => option.selected);
  assert.equal(chosen('#country')?.textContent, 'United States of America');
  assert.equal(chosen('#device')?.textContent, 'Mobile');
  assert.equal(chosen('#code')?.textContent, 'United States of America (+1)');
  assert.equal(document.querySelector('#phone-number').value, '(312) 555-0148');
  assert.equal(document.querySelector('#extension').value, '202');
  assert.equal(chosen('#source')?.textContent, 'LinkedIn');
});
