import { readLocalPages, type LocalPage } from '@/services/localPages';
import type { Paper } from './paper';

function paperKey(id: string) {
  return 'c6h6.log:paper:' + id;
}

export function removePaper(id: string) {
  localStorage.removeItem(paperKey(id));
}

// 落笔和离开页面时需要同步完成本地写入。
export function createPaperRepository(page: LocalPage) {
  const key = paperKey(page.id);

  function read(): Paper {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved);
    // 旧版表单中的正文作为第一段墨迹保留。
    return {
      writing: page.body ? [{ row: 0, x: 0, text: page.body }] : [],
      marks: [],
      photos: [],
    };
  }

  function update(change: (next: Paper) => void) {
    if (!readLocalPages().some(item => item.id === page.id)) throw new Error('页签已移除');
    const next = read();
    change(next);
    localStorage.setItem(key, JSON.stringify(next));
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
