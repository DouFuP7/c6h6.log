import type { LocalPage } from '@/services/localPages';
import type { Paper } from './paper';

// 落笔和离开页面时需要同步完成本地写入。
export function createPaperRepository(page: LocalPage) {
  const key = 'c6h6.log:paper:' + page.id;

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
    const next = read();
    change(next);
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  }

  function onExternalChange(refresh: () => void) {
    window.addEventListener('storage', event => {
      if (event.key === key) refresh();
    });
  }

  return { read, update, onExternalChange };
}
