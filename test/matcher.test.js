import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { matchDescriptor } from '../src/lib/matcher.js';
import { parseResumeText } from '../src/lib/parser.js';

const profile = parseResumeText(readFileSync(new URL('../samples/mina-ellison.txt', import.meta.url), 'utf8'));
profile.workAuthorization = 'Yes';
profile.savedAnswers = [{
  id: 'auth',
  question: 'Are you authorized to work in the United States?',
  answer: 'Yes'
}];

function field(partial) {
  return {
    tag: 'input',
    type: 'text',
    label: '',
    name: '',
    id: '',
    placeholder: '',
    autocomplete: '',
    options: [],
    currentValue: '',
    multiline: false,
    maxLength: null,
    ...partial
  };
}

test('uses autocomplete and labels for contact fields', () => {
  const email = matchDescriptor(field({
    type: 'email', label: 'Email address', name: 'email', autocomplete: 'email'
  }), profile);
  assert.equal(email.key, 'email');
  assert.equal(email.value, 'mina.ellison@example.com');
  assert.equal(email.needsAI, false);

  const first = matchDescriptor(field({ label: 'First name', name: 'first_name' }), profile);
  assert.equal(first.key, 'firstName');
  assert.equal(first.value, 'Mina');
});

test('does not treat a username as the candidate name', () => {
  const username = matchDescriptor(field({ label: 'Username', name: 'username', id: 'username' }), profile);
  assert.notEqual(username.key, 'fullName');
  assert.equal(username.value, '');
  assert.equal(username.needsAI, false);
});

test('sends essay questions to AI and reuses saved answers', () => {
  const essay = matchDescriptor(field({
    tag: 'textarea', label: 'Why do you want to work here?', multiline: true
  }), profile);
  assert.equal(essay.needsAI, true);
  assert.equal(essay.value, '');

  const saved = matchDescriptor(field({
    tag: 'radio',
    label: 'Are you authorized to work in the United States?',
    options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]
  }), profile);
  assert.equal(saved.source, 'profile');
  assert.equal(saved.value, 'Yes');
});

test('fills country, phone parts, and where you heard about the job', () => {
  const options = (labels) => labels.map((label) => ({ value: label.toLowerCase(), label }));
  const country = matchDescriptor(field({
    tag: 'select',
    label: 'Country*',
    options: options(['Please Select', 'United States of America', 'Canada', 'United Kingdom'])
  }), profile);
  assert.equal(country.key, 'country');
  assert.equal(country.value, 'United States');

  const device = matchDescriptor(field({
    tag: 'select',
    label: 'Phone Device Type*',
    options: options(['Please Select', 'Mobile', 'Landline'])
  }), profile);
  assert.equal(device.key, 'phoneDevice');
  assert.equal(device.value, 'Mobile');

  const code = matchDescriptor(field({
    tag: 'select',
    label: 'Country Phone Code*',
    options: options(['Please Select', 'United States of America (+1)', 'Canada (+1)', 'United Kingdom (+44)'])
  }), profile);
  assert.equal(code.key, 'phoneCode');
  assert.equal(code.value, 'United States');

  const number = matchDescriptor(field({ label: 'Phone number*' }), profile);
  assert.equal(number.key, 'phoneNumber');
  assert.equal(number.value, '(312) 555-0148');

  const extension = matchDescriptor(field({ label: 'Phone Extension' }), profile);
  assert.equal(extension.value, '');
  assert.equal(extension.needsAI, false);

  const heard = matchDescriptor(field({
    tag: 'select',
    label: 'How did you hear about us?*',
    options: options(['Please Select', 'LinkedIn', 'Company Website'])
  }), profile);
  assert.equal(heard.key, 'referral');
  assert.equal(heard.value, 'LinkedIn');
});

test('estimates years of experience', () => {
  const years = matchDescriptor(field({ label: 'Years of experience', name: 'years' }), profile);
  assert.equal(years.key, 'yearsExperience');
  assert.match(years.value, /^\d+(\.\d)?$/);
});
