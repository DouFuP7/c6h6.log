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

function readDirectory(forWrite = false): LocalPage[] {
  const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  if (!Array.isArray(data) || (forWrite && !data.every(isLocalPage))) throw new Error('无法读取页签目录');
  return data.filter(isLocalPage);
}

export function readLocalPages(trashed = false): LocalPage[] {
  try {
    return readDirectory().filter(page => Boolean(page.trashed) === trashed);
  } catch {
    return [];
  }
}

function writeDirectory(pages: LocalPage[]) {
  localStorage.setItem(storageKey, JSON.stringify(pages));
  refreshLocalPage();
}

export function createLocalPage(title: string) {
  const id = Array.from(crypto.getRandomValues(new Uint32Array(2)), part => part.toString(36)).join('-');
  writeDirectory([...readDirectory(true), { id, title, body: '', date: dateKey(new Date()) }]);
  return id;
}

export function updateLocalPage(id: string, change: (page: LocalPage) => void) {
  const pages = readDirectory(true);
  const page = pages.find(item => item.id === id);
  if (!page || page.purging) throw new Error('页签已移除');
  change(page);
  writeDirectory(pages);
}

// 清理原图需要跨越异步事务。期间保留目录项供重试，禁止恢复正在清理的页。
export function beginDiscard(ids: Set<string>) {
  const pages = readDirectory(true);
  const targets = pages.filter(page => ids.has(page.id));
  if (!ids.size || targets.length !== ids.size || targets.some(page => page.trashed !== true)) {
    throw new Error('垃圾桶已变化');
  }
  for (const page of targets) page.purging = true;
  writeDirectory(pages);
  return pages;
}

export function finishDiscard(ids: Set<string>) {
  const pages = readDirectory(true);
  writeDirectory(pages.filter(page => !(ids.has(page.id) && page.trashed && page.purging)));
}

export function onPagesChanged(refresh: (local: boolean) => void) {
  window.addEventListener(localPagesChanged, () => refresh(true));
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) refresh(false);
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh(false);
  });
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
  window.dispatchEvent(new Event(localPagesChanged));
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
