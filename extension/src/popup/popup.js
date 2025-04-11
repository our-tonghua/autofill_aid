import { roleLine } from '../lib/profile.js';
import { installPreviewChrome } from '../lib/preview-chrome.js';
import { activeResume, loadState, saveState } from '../lib/storage.js';
import { MARK, esc } from '../lib/util.js';

installPreviewChrome();

const status = document.querySelector('#status');

function say(text) {
  status.textContent = text || '';
}

async function render() {
  const state = await loadState();
  const current = activeResume(state);
  document.querySelector('#mark').innerHTML = MARK;
  document.querySelector('#name').textContent = current?.profile.fullName || 'No resume selected';
  document.querySelector('#detail').textContent = current ? roleLine(current.profile) : 'Open the desk and add a resume.';
  document.querySelector('#list').innerHTML = state.resumes.slice(0, 8).map((resume) => `
    <button class="pick" type="button" data-id="${esc(resume.id)}" aria-pressed="${resume.id === state.activeResumeId}">
      <span>${esc(resume.profile.fullName || resume.fileName)}</span>
      <span>${resume.id === state.activeResumeId ? 'In use' : 'Use'}</span>
    </button>
  `).join('') || '<p class="muted">No resumes yet.</p>';
  document.querySelector('#list').onclick = async (event) => {
    const button = event.target.closest('[data-id]');
    if (!button) return;
    state.activeResumeId = button.dataset.id;
    await saveState(state);
    await render();
    say('This resume will fill the next application.');
  };
  return state;
}

document.querySelector('#fill').onclick = async () => {
  const response = await chrome.runtime.sendMessage({ type: 'FILL_TAB' });
  say(response?.error || response?.text || 'Filled.');
};

document.querySelector('#draft').onclick = async () => {
  const response = await chrome.runtime.sendMessage({ type: 'OPEN_DRAFT' });
  say(response?.error || 'Review the drafts on the page before applying them.');
};

document.querySelector('#open').onclick = async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.sidePanel.open({ tabId: tab.id });
    window.close();
  } catch (error) {
    say(error.message || 'Open the side panel from the toolbar.');
  }
};

chrome.commands?.getAll?.().then((commands) => {
  const shortcut = commands?.find((command) => command.name === 'fill-page')?.shortcut;
  if (shortcut) document.querySelector('#shortcut').textContent = shortcut;
}).catch(() => {});

render().catch((error) => { say(error.message); });
