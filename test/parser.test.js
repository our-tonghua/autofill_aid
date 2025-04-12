import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseResumeText } from '../src/lib/parser.js';
import { totalYearsExperience } from '../src/lib/profile.js';

const mina = readFileSync(new URL('../samples/mina-ellison.txt', import.meta.url), 'utf8');
const arthur = readFileSync(new URL('../samples/arthur-okonkwo.txt', import.meta.url), 'utf8');

test('parses Mina’s contact, roles, school, and skills', () => {
  const profile = parseResumeText(mina);
  assert.equal(profile.fullName, 'Mina Ellison');
  assert.equal(profile.firstName, 'Mina');
  assert.equal(profile.lastName, 'Ellison');
  assert.equal(profile.headline, 'Staff software engineer');
  assert.equal(profile.email, 'mina.ellison@example.com');
  assert.equal(profile.phone, '(312) 555-0148');
  assert.equal(profile.city, 'Chicago');
  assert.equal(profile.state, 'IL');
  assert.match(profile.linkedin, /linkedin\.com\/in\/mina-ellison/);
  assert.match(profile.github, /github\.com\/mina-ellison/);
  assert.equal(profile.experience.length, 2);
  assert.equal(profile.experience[0].title, 'Staff Software Engineer');
  assert.equal(profile.experience[0].company, 'Lumen Ledger');
  assert.equal(profile.experience[0].location, 'Chicago, IL');
  assert.equal(profile.experience[0].current, true);
  assert.equal(profile.experience[0].bullets.length, 2);
  assert.equal(profile.experience[1].title, 'Software Engineer');
  assert.equal(profile.experience[1].company, 'Brightline Transit');
  assert.equal(profile.experience[1].current, false);
  assert.equal(profile.education[0].school, 'University of Illinois');
  assert.match(profile.education[0].degree, /Computer Science/);
  assert.deepEqual(profile.skills, ['TypeScript', 'Python', 'Distributed systems', 'APIs', 'Mentoring']);
  assert.deepEqual(profile.certifications, ['AWS Certified Developer']);
  const years = totalYearsExperience(profile);
  assert.ok(years > 7 && years < 9, `expected about 8 years, got ${years}`);
});

test('parses Arthur’s pipe-separated roles and UK location', () => {
  const profile = parseResumeText(arthur);
  assert.equal(profile.fullName, 'Arthur Okonkwo');
  assert.equal(profile.city, 'London');
  assert.equal(profile.country, 'United Kingdom');
  assert.equal(profile.phone, '+44 20 7946 0018');
  assert.equal(profile.website, 'https://okonkwo.studio');
  assert.equal(profile.experience[0].title, 'Product Designer');
  assert.equal(profile.experience[0].company, 'Northwind');
  assert.equal(profile.experience[0].current, true);
  assert.equal(profile.experience[1].title, 'Design Intern');
  assert.equal(profile.experience[1].company, 'Harbor & Co');
  assert.equal(profile.education[0].school, 'Royal College of Art');
  assert.match(profile.education[0].degree, /MA Design/);
  const years = totalYearsExperience(profile);
  assert.ok(years > 5 && years < 6.5, `expected about 5.5 years, got ${years}`);
});

test('tells a company line from a title line', () => {
  const profile = parseResumeText(`
Jordan Lee
Austin, TX

EXPERIENCE
Northwind Labs
Product Designer
2019 - 2022
- Shipped the design system
`);
  assert.equal(profile.experience[0].title, 'Product Designer');
  assert.equal(profile.experience[0].company, 'Northwind Labs');
  assert.equal(profile.experience[0].bullets[0], 'Shipped the design system');
  assert.equal(profile.city, 'Austin');
  assert.equal(profile.state, 'TX');
});

test('splits a phone extension from the number', () => {
  const profile = parseResumeText('Mina Ellison\nChicago, IL · mina@example.com · (312) 555-0148 ext. 202');
  assert.equal(profile.phone, '(312) 555-0148');
  assert.equal(profile.phoneExtension, '202');
});

test('empty text yields an empty profile', () => {
  const profile = parseResumeText('   ');
  assert.equal(profile.fullName, '');
  assert.deepEqual(profile.experience, []);
  assert.deepEqual(profile.skills, []);
});
