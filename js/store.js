// 데이터 저장 (IndexedDB, 서버 없음)
import { uid, clone } from './util.js';

const DB = 'monply';
const STORE = 'kv';
const VERSION = 1;

let db;
function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(key) {
  db ||= await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE).objectStore(STORE).get(key);
    t.onsuccess = () => res(t.result);
    t.onerror = () => rej(t.error);
  });
}
async function idbPut(key, val) {
  db ||= await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(val, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export function emptyState() {
  const g1 = uid(), g2 = uid(), g3 = uid();
  return {
    v: VERSION,
    settings: { onboarded: false, onboardStep: -1, lastBackup: null, periodStartDay: 1, comboOrder: [] },
    groups: [
      { id: g1, name: '생활비', order: 0 },
      { id: g2, name: '고정비', order: 1 },
      { id: g3, name: '저축', order: 2 },
    ],
    categories: [],
    accounts: [],
    autos: [],
    combos: [],
    months: {},
    entries: [],
    ledger: [],
  };
}

// 처음 쓸 때 제안하는 카테고리
export function suggestedCategories(state) {
  const [g1, g2, g3] = state.groups.map((g) => g.id);
  const list = [
    ['식비', '#E9C5A5', '🍚', g1, true],
    ['카페·간식', '#E3BFD1', '☕', g1, true],
    ['생활·쇼핑', '#C4BEE4', '🛍️', g1, true],
    ['약속·데이트', '#E6BCC7', '💞', g1, true],
    ['공부', '#BBD5AE', '📚', g1, false],
    ['예비비', '#E7D49D', '🧾', g1, false],
    ['교통', '#A7D2CB', '🚌', g2, false],
    ['관리비·통신', '#AECBE0', '🏠', g2, false],
    ['적금', '#A1B6CE', '💰', g3, false],
    ['투자', '#A9D1B9', '📈', g3, false],
  ];
  return list.map(([name, color, icon, groupId, weekly], i) => ({
    id: uid(), name, color, icon, groupId, weekly, defaultPayId: null, order: i, deleted: false,
  }));
}

export const store = {
  state: null,
  undoStack: [],
  listeners: new Set(),
  async load() {
    try {
      const s = await idbGet('state');
      this.state = s ? migrate(s) : emptyState();
    } catch (e) {
      console.error(e);
      this.state = emptyState();
    }
    try { navigator.storage?.persist?.(); } catch {}
    return this.state;
  },
  _saveTimer: null,
  save() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => idbPut('state', this.state).catch(console.error), 120);
  },
  async saveNow() {
    clearTimeout(this._saveTimer);
    await idbPut('state', this.state);
  },
  // 바꾸기: fn(state). undo=true 이면 되돌리기 가능
  commit(fn, { undo = false } = {}) {
    if (undo) {
      this.undoStack.push(clone(this.state));
      if (this.undoStack.length > 20) this.undoStack.shift();
    }
    const r = fn(this.state);
    this.save();
    this.emit();
    return r;
  },
  undo() {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.state = prev;
    this.save();
    this.emit();
    return true;
  },
  replace(s) {
    this.state = migrate(s);
    this.undoStack = [];
    this.save();
    this.emit();
  },
  on(f) { this.listeners.add(f); return () => this.listeners.delete(f); },
  emit() { this.listeners.forEach((f) => f(this.state)); },
};

function migrate(s) {
  const base = emptyState();
  for (const k of Object.keys(base)) if (s[k] === undefined) s[k] = base[k];
  s.settings = { ...base.settings, ...s.settings };
  s.v = VERSION;
  return s;
}

// ---------- 백업 ----------
export async function exportBackup() {
  const s = store.state;
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const name = `monply-백업-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
  const blob = new Blob([JSON.stringify(s, null, 1)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  let ok = false;
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'monply 백업' });
      ok = true;
    } catch (e) {
      if (e.name === 'AbortError') return false;
    }
  }
  if (!ok) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  store.commit((st) => { st.settings.lastBackup = new Date().toISOString(); });
  return true;
}

export function readBackupFile(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => {
      try {
        const s = JSON.parse(r.result);
        if (!s || !Array.isArray(s.entries) || !s.settings) throw new Error('monply 백업 파일이 아니에요');
        res(s);
      } catch (e) { rej(e); }
    };
    r.onerror = () => rej(r.error);
    r.readAsText(file);
  });
}
