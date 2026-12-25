import { dateKey } from './notebookDate';

const storageKey = 'c6h6.log:notebook-pages';
const localPagesChanged = 'notebook:pages-changed';

export interface LocalPage {
  id: string;
  title: string;
  body: string;
  date?: string;
  trashed?: boolean;
  purging?: boolean;
}

function isLocalPage(value: unknown): value is LocalPage {
  if (!value || typeof value !== 'object') return false;

  const page = value as Partial<LocalPage>;
  return typeof page.id === 'string'
    && typeof page.title === 'string'
    && typeof page.body === 'string';
}

function directorySnapshot(raw: string, pages: LocalPage[], valid: boolean) {
  const active = pages.filter(page => !page.trashed);
  return {
    raw, pages, valid, active,
    trashed: pages.filter(page => page.trashed),
    index: new Map(active.map((page, i) => [page.id, i])),
  };
}

let cached: ReturnType<typeof directorySnapshot> | undefined;

function directory(fresh = false) {
  if (cached && !fresh) return cached;
  const raw = localStorage.getItem(storageKey) ?? '[]';
  if (cached?.raw === raw) return cached;
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error('无法读取页签目录');
  const pages = data.filter(isLocalPage);
  cached = directorySnapshot(raw, pages, pages.length === data.length);
  return cached;
}

// 写入前与最新目录比对。只复制要修改的记录，避免保存失败时污染共享快照。
function editablePages() {
  const snapshot = directory(true);
  if (!snapshot.valid) throw new Error('无法读取页签目录');
  return snapshot.pages.slice();
}

export function readLocalPages(trashed = false): readonly LocalPage[] {
  try {
    const snapshot = directory();
    return trashed ? snapshot.trashed : snapshot.active;
  } catch {
    return [];
  }
}

export function localPageIndex(id: string | null, fresh = false) {
  if (!id) return -1;
  try {
    return directory(fresh).index.get(id) ?? -1;
  } catch {
    return -1;
  }
}

function writeDirectory(pages: LocalPage[]) {
  const raw = JSON.stringify(pages);
  if (raw === cached?.raw) return refreshLocalPage();
  localStorage.setItem(storageKey, raw);
  cached = directorySnapshot(raw, pages, true);
  refreshLocalPage();
}

export function createLocalPage(title: string) {
  const id = Array.from(crypto.getRandomValues(new Uint32Array(2)), part => part.toString(36)).join('-');
  const pages = editablePages();
  pages.push({ id, title, body: '', date: dateKey(new Date()) });
  writeDirectory(pages);
  return id;
}

export function updateLocalPage(id: string, change: (page: LocalPage) => void) {
  const pages = editablePages();
  const index = pages.findIndex(item => item.id === id);
  const page = pages[index];
  if (!page || page.purging) throw new Error('页签已移除');
  pages[index] = { ...page };
  change(pages[index]);
  writeDirectory(pages);
}

// 清理原图需要跨越异步事务。期间保留目录项供重试，禁止恢复正在清理的页。
export function beginDiscard(ids: Set<string>) {
  const pages = editablePages();
  const targets = pages.filter(page => ids.has(page.id));
  if (!ids.size || targets.length !== ids.size || targets.some(page => page.trashed !== true)) {
    throw new Error('垃圾桶已变化');
  }
  pages.forEach((page, index) => {
    if (ids.has(page.id)) pages[index] = { ...page, purging: true };
  });
  writeDirectory(pages);
  return pages;
}

export function finishDiscard(ids: Set<string>) {
  const pages = editablePages();
  writeDirectory(pages.filter(page => !(ids.has(page.id) && page.trashed && page.purging)));
}

// 同一轮通知只失效一次，页签、日历和编辑器共用随后读出的目录。
let listening = false;
export function onPagesChanged(refresh: (local: boolean) => void) {
  if (!listening) {
    listening = true;
    function invalidate() {
      cached = undefined;
      window.dispatchEvent(new CustomEvent(localPagesChanged, { detail: false }));
    }
    window.addEventListener('storage', event => {
      if (event.key === storageKey || event.key === null) invalidate();
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) invalidate();
    });
  }
  window.addEventListener(localPagesChanged, event => refresh((event as CustomEvent<boolean>).detail));
}

export function localPageHref(id: string) {
  return '/notes/?' + new URLSearchParams({ page: id });
}

export function currentPageId() {
  return location.pathname.replace(/\/$/, '') === '/notes'
    ? new URLSearchParams(location.search).get('page')
    : null;
}

export function preparePageChange() {
  return window.dispatchEvent(new Event('notebook:before-page-change', { cancelable: true }));
}

export function refreshLocalPage() {
  window.dispatchEvent(new CustomEvent(localPagesChanged, { detail: true }));
}

export function navigateLocalPage(id: string, mode: 'push' | 'replace') {
  if (mode === 'push') {
    const position = (history.state?.diaryPosition ?? 0) + 1;
    history.pushState({ diaryPosition: position }, '', localPageHref(id));
  } else {
    history.replaceState(history.state, '', localPageHref(id));
  }
  refreshLocalPage();
}
