import assert from 'node:assert/strict';
import test from 'node:test';
import { parseModelJson } from '../src/lib/ai.js';
import { mergeRefined } from '../src/lib/profile.js';

test('reads JSON wrapped in a model fence', () => {
  assert.deepEqual(parseModelJson('```json\n{"ok":true}\n```'), { ok: true });
  assert.deepEqual(parseModelJson('Here you go {"answers":[]} .'), { answers: [] });
});

test('an AI parse does not erase saved answers', () => {
  const previous = {
    fullName: 'Mina Ellison',
    savedAnswers: [{ id: '1', question: 'Visa?', answer: 'No' }],
    skills: ['TypeScript']
  };
  const merged = mergeRefined(previous, {
    fullName: 'Mina Ellison',
    skills: ['TypeScript', 'Python'],
    savedAnswers: [{ id: 'x', question: 'Invented', answer: 'Yes' }]
  });
  assert.deepEqual(merged.skills, ['TypeScript', 'Python']);
  assert.equal(merged.savedAnswers[0].answer, 'No');
  assert.equal(merged.savedAnswers.length, 1);
});
