import { localPageIndex, type LocalPage } from '@/services/localPages';
import type { Paper } from './paper';

// 新建改动过的数组，旧数组和其中的对象仅供读取。存储失败时仍可用原快照回退。
export type PaperChange = (current: {
  readonly [Key in keyof Paper]: Readonly<Paper[Key]>;
}) => Partial<Paper>;

function paperKey(id: string) {
  return 'c6h6.log:paper:' + id;
}

export function removePaper(id: string) {
  localStorage.removeItem(paperKey(id));
}

// 落笔和离开页面时需要同步完成本地写入。
export function createPaperRepository(page: LocalPage) {
  const key = paperKey(page.id);

  let cache: { raw: string | null; paper: Paper } | undefined;

  function read(): Paper {
    const raw = localStorage.getItem(key);
    if (cache && cache.raw === raw) return cache.paper;
    // 旧版表单中的正文作为第一段墨迹保留。
    const paper: Paper = raw ? JSON.parse(raw) : {
      writing: page.body ? [{ row: 0, x: 0, text: page.body }] : [],
      marks: [],
      photos: [],
    };
    cache = { raw, paper };
    return paper;
  }

  function update(change: PaperChange) {
    if (localPageIndex(page.id, true) < 0) throw new Error('页签已移除');
    const current = read();
    const next = { ...current, ...change(current) };
    const raw = JSON.stringify(next);
    if (raw === cache?.raw) return current;
    localStorage.setItem(key, raw);
    cache = { raw, paper: next };
    return next;
  }

  function onExternalChange(refresh: () => void) {
    function listener(event: StorageEvent) {
      if (event.key === key && event.newValue !== null) refresh();
    }
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }

  return { read, update, onExternalChange };
}
