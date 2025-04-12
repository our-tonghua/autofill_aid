import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import { applyResumeFile } from '../src/lib/fill.js';
import { acceptAllows, pickResumeInput } from '../src/lib/resume-file.js';

function page(html) {
  return parseHTML(`<!doctype html><html><body>${html}</body></html>`).document;
}

test('picks the resume upload and leaves the cover letter', () => {
  const document = page(`
    <label>Cover letter <input id="cover" name="coverLetter" type="file" accept=".pdf"></label>
    <label>Resume <input id="resume" name="resume" type="file" accept=".pdf,.docx"></label>
    <label>Photo <input id="photo" type="file" accept="image/*"></label>
  `);
  assert.equal(pickResumeInput(document).id, 'resume');
});

test('picks a single document upload that is not labeled resume', () => {
  const document = page(`
    <label>Upload <input id="upload" type="file" accept=".pdf,.doc,.docx"></label>
  `);
  assert.equal(pickResumeInput(document).id, 'upload');
});

test('does not pick a cover letter when it is the only file field', () => {
  const document = page(`
    <label>Cover letter <input id="cover" name="cover_letter" type="file" accept=".pdf"></label>
  `);
  assert.equal(pickResumeInput(document), null);
});

test('does not guess between two unlabeled document uploads', () => {
  const document = page(`
    <input id="one" type="file" accept=".pdf">
    <input id="two" type="file" accept=".pdf">
  `);
  assert.equal(pickResumeInput(document), null);
});

test('attaches the stored resume and skips the cover letter', () => {
  const document = page(`
    <form>
      <label>Resume <input id="resume" name="resume" type="file" accept=".pdf,.txt,text/plain"></label>
      <label>Cover letter <input id="cover" name="coverLetter" type="file" accept=".pdf"></label>
    </form>
  `);
  const file = new File(['Mina Ellison'], 'mina-ellison.txt', { type: 'text/plain' });
  const result = applyResumeFile(document, file, {});
  const resume = document.querySelector('#resume');
  const cover = document.querySelector('#cover');
  assert.equal(cover.getAttribute('data-desk-file-target'), null);
  assert.equal(cover.files?.length || 0, 0);
  if (result.report.some((item) => item.status === 'filled')) {
    assert.equal(resume.files[0].name, 'mina-ellison.txt');
  } else {
    assert.equal(resume.getAttribute('data-desk-file-target'), result.fileToken);
    assert.ok(result.fileToken);
  }
});

test('reports a missing file when the resume field is there', () => {
  const document = page(`<label>Resume <input id="resume" type="file" accept=".pdf"></label>`);
  const result = applyResumeFile(document, null, {});
  assert.equal(result.report[0].status, 'file-missing');
});

test('refuses a text file when the resume field only accepts pdf', () => {
  const document = page(`<label>Resume <input id="resume" type="file" accept=".pdf,application/pdf"></label>`);
  const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
  const result = applyResumeFile(document, file, {});
  assert.equal(result.report[0].status, 'file-type');
});

test('accepts a stored pdf when the field asks for pdf or word', () => {
  const file = { name: 'Mina Ellison.pdf', type: 'application/pdf' };
  assert.equal(acceptAllows('.pdf,.doc,.docx,application/pdf', file), true);
  assert.equal(acceptAllows('.doc,.docx', file), false);
  assert.equal(acceptAllows('', file), true);
});
