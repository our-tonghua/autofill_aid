import { draftAnswers, refineProfile, testConnection } from '../lib/ai.js';
import { bytesToBase64, loadResumeFile } from '../lib/files.js';
import { attachMarkedFile } from '../lib/resume-file.js';
import { reportLine } from '../lib/scan.js';
import { activeResume, addHidden, loadState, removeHidden } from '../lib/storage.js';
import { uid } from '../lib/util.js';

const portsByTab = new Map();

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'fill',
      title: 'Autofill with Application Desk',
      contexts: ['page'],
      documentUrlPatterns: ['http://*/*', 'https://*/*']
    });
  });
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'desk') return;
  const tabId = port.sender?.tab?.id;
  if (tabId == null) return;
  port.__frameId = port.sender?.frameId ?? 0;
  const ports = portsByTab.get(tabId) || new Set();
  ports.add(port);
  portsByTab.set(tabId, ports);
  port.onDisconnect.addListener(() => {
    ports.delete(port);
    if (!ports.size) portsByTab.delete(tabId);
  });
});

function requestFrames(tabId, message, timeout = 3500) {
  const ports = [...(portsByTab.get(tabId) || [])];
  const requestId = uid();
  return new Promise((resolve) => {
    if (!ports.length) {
      resolve([]);
      return;
    }
    const results = [];
    let pending = ports.length;
    let finished = false;
    const listeners = [];
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      for (const entry of listeners) entry.port.onMessage.removeListener(entry.onMessage);
      resolve(results);
    };
    const timer = setTimeout(finish, timeout);
    for (const port of ports) {
      const onMessage = (msg) => {
        if (!msg || msg.requestId !== requestId) return;
        results.push({ ...msg, frameId: port.__frameId ?? 0 });
        pending -= 1;
        if (pending <= 0) finish();
      };
      listeners.push({ port, onMessage });
      port.onMessage.addListener(onMessage);
      try {
        port.postMessage({ ...message, requestId });
      } catch {
        pending -= 1;
      }
    }
    if (pending <= 0) finish();
  });
}

async function activeTabId() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id ?? null;
}

async function ensureInjected(tabId) {
  if (portsByTab.get(tabId)?.size) return;
  try {
    await chrome.scripting.insertCSS({
      target: { tabId, allFrames: true },
      files: ['src/content/highlight.css']
    });
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ['dist/content.js']
    });
  } catch (error) {
    const message = String(error?.message || error);
    if (/cannot access|chrome:|restricted|cannot be scripted/i.test(message)) {
      throw new Error('Application Desk cannot fill this browser page. Open the job application tab.');
    }
  }
  const started = Date.now();
  while (!portsByTab.get(tabId)?.size && Date.now() - started < 1500) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

function notifyTop(tabId, message) {
  notifyFrame(tabId, 0, message);
}

function notifyFrame(tabId, frameId, message) {
  for (const port of portsByTab.get(tabId) || []) {
    if ((port.__frameId ?? 0) === frameId) {
      try { port.postMessage(message); } catch { /* The frame went away. */ }
    }
  }
}

async function resumeFilePayload(resume) {
  if (!resume?.sourceFile) return null;
  const record = await loadResumeFile(resume.id);
  if (!record?.bytes) return null;
  return { name: record.name, type: record.type, bytes: record.bytes };
}

async function settleFileTargets(tabId, frames, payload) {
  if (!payload?.bytes) return;
  const encoded = bytesToBase64(payload.bytes);
  for (const frame of frames) {
    if (!frame.fileToken) continue;
    let ok = false;
    try {
      const [result] = await chrome.scripting.executeScript({
        target: { tabId, frameIds: [frame.frameId || 0] },
        world: 'MAIN',
        func: attachMarkedFile,
        args: [frame.fileToken, encoded, payload.name, payload.type || '']
      });
      ok = result?.result === true;
    } catch {
      ok = false;
    }
    notifyFrame(tabId, frame.frameId || 0, {
      type: ok ? 'FILE_DONE' : 'FILE_CANCEL',
      token: frame.fileToken
    });
    frame.report = [...(frame.report || []), {
      status: ok ? 'filled' : 'unsupported',
      label: 'Resume file',
      source: 'profile'
    }];
  }
}

function badge(tabId, report) {
  const filled = report.filter((item) => item.status === 'filled').length;
  chrome.action.setBadgeBackgroundColor({ tabId, color: filled ? '#1d5c45' : '#8a5a12' });
  chrome.action.setBadgeText({ tabId, text: filled ? String(filled) : '' });
  if (filled) setTimeout(() => chrome.action.setBadgeText({ tabId, text: '' }), 4000);
}

async function fillTab(tabId) {
  if (tabId == null) return { ok: false, error: 'No active tab.' };
  const state = await loadState();
  const resume = activeResume(state);
  if (!resume) return { ok: false, error: 'Choose a resume in Application Desk first.' };
  await ensureInjected(tabId);
  const resumeFile = await resumeFilePayload(resume);
  const frames = await requestFrames(tabId, {
    type: 'FILL_PROFILE',
    token: uid(),
    profile: resume.profile,
    settings: state.settings,
    resumeFile
  }, resumeFile ? 8000 : 3500);
  if (!frames.length) return { ok: false, error: 'Refresh the application tab, then try again.' };
  await settleFileTargets(tabId, frames, resumeFile);
  const report = frames.flatMap((frame) => frame.report || []);
  const name = resume.profile.fullName;
  notifyTop(tabId, { type: 'SHOW_REPORT', text: reportLine(report, name) });
  badge(tabId, report);
  return { ok: true, report, name, text: reportLine(report, name) };
}

async function scanTab(tabId) {
  const state = await loadState();
  const resume = activeResume(state);
  if (!resume) return { ok: false, error: 'Choose a resume in Application Desk first.' };
  await ensureInjected(tabId);
  const token = uid();
  const frames = await requestFrames(tabId, {
    type: 'SCAN',
    token,
    profile: resume.profile,
    settings: state.settings
  });
  if (!frames.length) return { ok: false, error: 'Refresh the application tab, then try again.' };
  return {
    ok: true,
    token,
    name: resume.profile.fullName,
    page: frames.find((frame) => frame.page)?.page || null,
    fields: frames.flatMap((frame) => frame.fields || [])
  };
}

async function prepareDrafts(tabId) {
  const scanned = await scanTab(tabId);
  if (!scanned.ok) return scanned;
  const questions = scanned.fields.filter((field) => field.needsAI);
  if (!questions.length) {
    return { ...scanned, drafts: [], note: 'No open questions on this page.' };
  }
  const state = await loadState();
  const resume = activeResume(state);
  const answers = await draftAnswers({
    settings: state.settings,
    profile: resume.profile,
    questions,
    page: scanned.page
  });
  const drafts = questions.slice(0, 12).map((question) => {
    const found = answers.find((answer) => answer.id === question.id);
    return {
      id: question.id,
      label: question.label,
      answer: found?.answer || '',
      confidence: found?.confidence || 'low',
      options: question.options || []
    };
  });
  return {
    ...scanned,
    drafts,
    truncated: questions.length > 12
  };
}

async function applyFields(tabId, token, assignments) {
  await ensureInjected(tabId);
  const state = await loadState();
  const resume = activeResume(state);
  const resumeFile = await resumeFilePayload(resume);
  const frames = await requestFrames(tabId, {
    type: 'APPLY',
    token,
    assignments,
    settings: state.settings,
    resumeFile
  }, resumeFile ? 8000 : 3500);
  await settleFileTargets(tabId, frames, resumeFile);
  const report = frames.flatMap((frame) => frame.report || []);
  if (frames.some((frame) => frame.stale) && !report.length) {
    return { ok: false, error: 'The form changed. Scan it again.' };
  }
  const name = resume?.profile.fullName || '';
  notifyTop(tabId, { type: 'SHOW_REPORT', text: reportLine(report, name) });
  badge(tabId, report);
  return { ok: true, report, text: reportLine(report, name) };
}

async function undoTab(tabId) {
  await requestFrames(tabId, { type: 'UNDO' });
  notifyTop(tabId, { type: 'SHOW_REPORT', text: 'Restored the fields from the last fill.' });
  chrome.action.setBadgeText({ tabId, text: '' });
  return { ok: true };
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'fill-page') return;
  const tabId = await activeTabId();
  const result = await fillTab(tabId);
  if (!result.ok && tabId != null) notifyTop(tabId, { type: 'SHOW_REPORT', text: result.error });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'fill' && tab?.id != null) await fillTab(tab.id);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const tabId = message.tabId || sender.tab?.id;
  const respond = (promise) => {
    promise.then(sendResponse).catch((error) => sendResponse({ ok: false, error: error.message || 'Something went wrong.' }));
  };
  if (message.type === 'FILL_TAB') {
    respond((async () => fillTab(tabId ?? await activeTabId()))());
    return true;
  }
  if (message.type === 'SCAN_TAB') {
    respond((async () => scanTab(tabId ?? await activeTabId()))());
    return true;
  }
  if (message.type === 'PREPARE_DRAFTS') {
    respond((async () => prepareDrafts(tabId ?? await activeTabId()))());
    return true;
  }
  if (message.type === 'APPLY_FIELDS') {
    respond((async () => applyFields(tabId ?? await activeTabId(), message.token, message.assignments || []))());
    return true;
  }
  if (message.type === 'UNDO_TAB') {
    respond((async () => undoTab(tabId ?? await activeTabId()))());
    return true;
  }
  if (message.type === 'ADD_HIDDEN_HOST') {
    respond(addHidden(message.host).then(() => ({ ok: true })));
    return true;
  }
  if (message.type === 'REMOVE_HIDDEN_HOST') {
    respond(removeHidden(message.host).then((hosts) => ({ ok: true, hosts })));
    return true;
  }
  if (message.type === 'TEST_AI') {
    respond(loadState().then((state) => testConnection(state.settings)).then((text) => ({ ok: true, text })));
    return true;
  }
  if (message.type === 'REFINE') {
    respond(loadState().then(async (state) => {
      const profile = await refineProfile({ settings: state.settings, rawText: message.rawText });
      return { ok: true, profile };
    }));
    return true;
  }
  if (message.type === 'OPEN_DRAFT') {
    respond((async () => {
      const id = tabId ?? await activeTabId();
      await ensureInjected(id);
      notifyTop(id, { type: 'OPEN_DRAFT' });
      return { ok: true };
    })());
    return true;
  }
  if (message.type === 'OPEN_DESK') {
    respond((async () => {
      const id = tabId ?? await activeTabId();
      await chrome.sidePanel.setOptions({ tabId: id, path: 'src/sidepanel/index.html', enabled: true });
      await chrome.sidePanel.open({ tabId: id });
      return { ok: true };
    })());
    return true;
  }
  return false;
});
