const MEMORY_KEY = 'application-desk-preview';

function readMemory() {
  try {
    return JSON.parse(localStorage.getItem(MEMORY_KEY) || '{}');
  } catch {
    return {};
  }
}

export function installPreviewChrome() {
  if (globalThis.chrome?.runtime?.id && !globalThis.chrome.runtime.preview) return;
  if (globalThis.chrome?.runtime?.preview && globalThis.chrome.storage?.local) return;
  const memory = readMemory();
  const listeners = new Set();
  globalThis.chrome = {
    runtime: {
      id: 'preview',
      preview: true,
      getURL(path) {
        return new URL(`../../${String(path).replace(/^\//, '')}`, location.href).toString();
      },
      async sendMessage(message) {
        if (message?.type === 'FILL_TAB' || message?.type === 'SCAN_TAB' || message?.type === 'PREPARE_DRAFTS' || message?.type === 'APPLY_FIELDS') {
          return { ok: false, error: 'This browser preview edits the library only. Load the extension in Chrome to fill a real application.' };
        }
        if (message?.type === 'TEST_AI' || message?.type === 'DRAFT' || message?.type === 'REFINE') {
          return { ok: false, error: 'AI calls run from the installed extension, using the key in Settings.' };
        }
        return { ok: false, error: 'Not available in the browser preview.' };
      },
      onMessage: { addListener() {} },
      lastError: null
    },
    storage: {
      local: {
        async get(keys) {
          if (keys == null) return { ...memory };
          const names = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys || {});
          const out = {};
          for (const name of names) out[name] = memory[name];
          return out;
        },
        async set(values) {
          Object.assign(memory, values);
          localStorage.setItem(MEMORY_KEY, JSON.stringify(memory));
          const changes = {};
          for (const [key, value] of Object.entries(values)) changes[key] = { newValue: value };
          listeners.forEach((listener) => listener(changes, 'local'));
        }
      },
      onChanged: {
        addListener(listener) { listeners.add(listener); },
        removeListener(listener) { listeners.delete(listener); }
      }
    },
    tabs: {
      async query() {
        return [{ id: 1, url: location.href, title: document.title, active: true }];
      }
    },
    sidePanel: {
      async open() {},
      async setOptions() {},
      setPanelBehavior() {}
    },
    permissions: {
      async request() { return true; },
      async contains() { return true; }
    },
    action: {
      setBadgeText() {},
      setBadgeBackgroundColor() {}
    },
    contextMenus: {
      create() {},
      onClicked: { addListener() {} }
    },
    commands: {
      async getAll() { return [{ name: 'fill-page', shortcut: 'Alt+Shift+F' }]; },
      onCommand: { addListener() {} }
    },
    scripting: { async executeScript() {}, async insertCSS() {} }
  };
}
