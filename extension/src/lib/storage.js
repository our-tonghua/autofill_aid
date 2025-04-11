import { sanitizeProfile } from './profile.js';
import { uid } from './util.js';

export const STATE_KEY = 'deskState';
export const HIDDEN_KEY = 'deskHiddenHosts';

export const PROVIDERS = {
  openai: {
    label: 'GPT',
    model: 'gpt-6-luna',
    baseUrl: 'https://api.openai.com/v1',
    hint: 'OpenAI. Luna is the fast default. You can switch the model if your key uses another one.'
  },
  anthropic: {
    label: 'Claude',
    model: 'claude-sonnet-5-5',
    baseUrl: 'https://api.anthropic.com',
    hint: 'Anthropic. Sonnet is the default. Haiku is faster; Opus is slower and more expensive.'
  },
  compatible: {
    label: 'OpenAI-compatible',
    model: 'gpt-6-luna',
    baseUrl: 'http://localhost:1234/v1',
    hint: 'Cursor does not offer an API for answering application questions. Use this for OpenRouter, LM Studio, Ollama’s OpenAI endpoint, or any server that accepts /v1/chat/completions.'
  }
};

export const MODEL_SUGGESTIONS = {
  openai: ['gpt-6-luna', 'gpt-6.1-sol', 'gpt-6-astra'],
  anthropic: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'],
  compatible: ['gpt-6-luna', 'claude-sonnet-5-5']
};

export function defaultSettings() {
  return {
    provider: 'openai',
    apiKey: '',
    model: PROVIDERS.openai.model,
    baseUrl: PROVIDERS.openai.baseUrl,
    overwrite: false,
    showButton: true
  };
}

export function emptyState() {
  return {
    version: 1,
    folders: [{
      id: uid(),
      name: 'My resumes',
      color: '#c2410c',
      createdAt: Date.now(),
      isDefault: true
    }],
    resumes: [],
    activeResumeId: null,
    settings: defaultSettings()
  };
}

function sourceFileMeta(file) {
  if (!file?.name) return null;
  return {
    name: String(file.name).slice(0, 180),
    type: String(file.type || '').slice(0, 160),
    size: Number(file.size) || 0
  };
}

export function normalizeState(stored) {
  const fallback = emptyState();
  const settings = { ...defaultSettings(), ...(stored?.settings || {}) };
  if (!PROVIDERS[settings.provider]) settings.provider = 'openai';
  const folders = Array.isArray(stored?.folders) && stored.folders.length
    ? stored.folders.map((folder) => ({
      id: String(folder.id || uid()),
      name: String(folder.name || 'Folder').slice(0, 80),
      color: /^#[0-9a-fA-F]{6}$/.test(folder.color || '') ? folder.color : '#c2410c',
      createdAt: folder.createdAt || Date.now(),
      isDefault: Boolean(folder.isDefault)
    }))
    : fallback.folders;
  const folderIds = new Set(folders.map((folder) => folder.id));
  const resumes = (Array.isArray(stored?.resumes) ? stored.resumes : []).map((resume) => ({
    id: String(resume.id || uid()),
    folderId: folderIds.has(resume.folderId) ? resume.folderId : folders[0].id,
    fileName: String(resume.fileName || 'Resume').slice(0, 180),
    rawText: String(resume.rawText || '').slice(0, 200000),
    uploadedAt: resume.uploadedAt || Date.now(),
    parser: resume.parser === 'ai' || resume.parser === 'manual' ? resume.parser : 'local',
    sourceFile: sourceFileMeta(resume.sourceFile),
    profile: sanitizeProfile(resume.profile)
  }));
  const activeResumeId = resumes.some((resume) => resume.id === stored?.activeResumeId)
    ? stored.activeResumeId
    : (resumes[0]?.id || null);
  return { version: 1, folders, resumes, activeResumeId, settings };
}

export async function loadState() {
  const bag = await chrome.storage.local.get(STATE_KEY);
  if (!bag[STATE_KEY]) {
    const state = emptyState();
    await chrome.storage.local.set({ [STATE_KEY]: state });
    return state;
  }
  return normalizeState(bag[STATE_KEY]);
}

export async function saveState(state) {
  await chrome.storage.local.set({ [STATE_KEY]: state });
}

export function activeResume(state) {
  return state?.resumes?.find((resume) => resume.id === state.activeResumeId) || null;
}

export async function loadHidden() {
  const bag = await chrome.storage.local.get(HIDDEN_KEY);
  return Array.isArray(bag[HIDDEN_KEY]) ? bag[HIDDEN_KEY].filter((host) => typeof host === 'string') : [];
}

export async function addHidden(host) {
  const list = await loadHidden();
  if (host && !list.includes(host)) list.push(host);
  await chrome.storage.local.set({ [HIDDEN_KEY]: list });
  return list;
}

export async function removeHidden(host) {
  const list = (await loadHidden()).filter((item) => item !== host);
  await chrome.storage.local.set({ [HIDDEN_KEY]: list });
  return list;
}
