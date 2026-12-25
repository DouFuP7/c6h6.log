const storageKey = 'c6h6.log:notebook-pages';

export const localPagesChanged = 'notebook:pages-changed';

export interface LocalPage {
  id: string;
  title: string;
  body: string;
}

function isLocalPage(value: unknown): value is LocalPage {
  if (!value || typeof value !== 'object') return false;

  const page = value as Partial<LocalPage>;
  return typeof page.id === 'string'
    && typeof page.title === 'string'
    && typeof page.body === 'string';
}

export function readLocalPages(): LocalPage[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(data) ? data.filter(isLocalPage) : [];
  } catch {
    return [];
  }
}

export function writeLocalPages(pages: LocalPage[]) {
  localStorage.setItem(storageKey, JSON.stringify(pages));
  window.dispatchEvent(new Event(localPagesChanged));
}

export function localPageHref(id: string) {
  return '/notes/?' + new URLSearchParams({ page: id });
}
