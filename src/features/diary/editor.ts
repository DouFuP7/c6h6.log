import type { LocalPage } from '@/services/localPages';
import { clamp, lineHeight, paperWidth, strokeBounds } from './paper';
import type { InkPoint, Paper, Point, Writing } from './paper';
import { createPaperRepository, type PaperChange } from './paperRepository';
import { enableDrawing } from './drawing';
import { enablePhotos } from './photos';

export function openDiary(diary: HTMLElement, page: LocalPage) {
  const sheet = diary.querySelector<HTMLElement>('.diary-sheet')!;
  const ink = sheet.querySelector<HTMLElement>('.diary-ink')!;
  const marks = sheet.querySelector<SVGSVGElement>('.diary-marks')!;
  const draft = sheet.querySelector<HTMLElement>('.diary-draft')!;
  const tools = document.querySelector<HTMLElement>('.diary-tools')!;
  const status = tools.querySelector('span')!;

  function message(text: string) {
    status.textContent = text;
  }

  let repository = createPaperRepository(page);
  let paper: Paper;
  try {
    paper = repository.read();
  } catch {
    message('无法读取本页，请检查浏览器存储设置。');
    return;
  }

  function save(change: PaperChange) {
    try {
      paper = repository.update(change);
      message('');
      return true;
    } catch {
      message('本次改动未保存，请检查浏览器存储空间。');
      return false;
    }
  }

  // 输入草稿会频繁触发布局。已保存的照片和笔迹仅在数组更换后重新计算高度。
  const bottoms = new WeakMap<object, number>();
  function bottom<T>(items: T[], measure: (item: T) => number) {
    let value = bottoms.get(items);
    if (value === undefined) {
      value = items.reduce((max, item) => Math.max(max, measure(item)), 0);
      bottoms.set(items, value);
    }
    return value;
  }

  function fitSheet() {
    const scale = diary.clientWidth / paperWidth;
    if (!scale) return;
    const lastWriting = Math.max(ink.scrollHeight, draft.hidden ? 0 : draft.offsetTop + draft.offsetHeight);
    const lastPhoto = bottom(paper.photos, photo =>
      photo.y + Math.hypot(photo.width, photo.width * photo.ratio) / 2);
    const lastMark = bottom(paper.marks, points => strokeBounds(points).bottom);
    const rows = Math.ceil(Math.max(lastWriting, lastPhoto, lastMark) / lineHeight);
    diary.style.minHeight = (rows + 1) * lineHeight * scale + 'px';
    sheet.style.height = diary.clientHeight / scale + 'px';
    sheet.style.transform = 'scale(' + scale + ')';
    diary.style.backgroundSize = '100% ' + lineHeight * scale + 'px';
  }

  sheet.style.width = paperWidth + 'px';
  sheet.style.setProperty('--row', lineHeight + 'px');
  new ResizeObserver(fitSheet).observe(diary);
  document.fonts.addEventListener('loadingdone', fitSheet);

  function positionText(element: HTMLElement, row: number, x: number) {
    element.style.top = row * lineHeight + 'px';
    element.style.textIndent = x + 'px';
  }

  function write(entry: Writing) {
    const line = document.createElement('div');
    positionText(line, entry.row, entry.x);
    line.textContent = entry.text;
    ink.append(line);
  }

  const paths = new WeakMap<InkPoint[], SVGPolylineElement>();
  function drawMark(points: InkPoint[], before: Element | null = null) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    path.setAttribute('points', points.map(point => point.x + ',' + point.y).join(' '));
    if (points[0]?.size) path.setAttribute('stroke-width', String(points[0].size));
    paths.set(points, path);
    marks.insertBefore(path, before);
    return path;
  }

  function renderMarks(strokes: InkPoint[][]) {
    // 擦除只会切分或移除笔迹，未变化的点列保持原顺序和 SVG 节点。
    let cursor = marks.firstElementChild;
    function removeUntil(end: Element | null) {
      while (cursor && cursor !== end) {
        const obsolete = cursor;
        cursor = cursor.nextElementSibling;
        obsolete.remove();
      }
    }
    for (const stroke of strokes) {
      const path = paths.get(stroke);
      if (path?.parentNode !== marks) {
        drawMark(stroke, cursor);
        continue;
      }
      removeUntil(path);
      cursor = path.nextElementSibling;
    }
    removeUntil(null);
  }

  function renderInk() {
    ink.replaceChildren();
    marks.replaceChildren();
    paper.writing.forEach(write);
    for (const stroke of paper.marks) drawMark(stroke);
    fitSheet();
  }
  renderInk();

  let row = 0;
  let indent = 0;
  let composing = false;

  function commit() {
    if (draft.hidden) return true;
    if (composing) return false;
    const text = draft.innerText.replace(/\r/g, '');
    if (text.trim()) {
      const entry = { row, x: indent, text };
      if (!save(({ writing }) => ({ writing: [...writing, entry] }))) {
        draft.focus({ preventScroll: true });
        return false;
      }
      write(entry);
    }
    draft.hidden = true;
    draft.textContent = '';
    fitSheet();
    return true;
  }

  function startWriting(point: Point) {
    if (!commit()) return;
    row = Math.max(0, Math.floor(point.y / lineHeight));
    indent = clamp(point.x, 0, paperWidth - 23);
    // 点到已有字迹时从它后面续写，原文始终不可编辑。
    const bounds = sheet.getBoundingClientRect();
    const scale = bounds.width / paperWidth;
    const range = document.createRange();
    for (const line of ink.children) {
      // 只有覆盖当前行的段落才需要测量每行文字的边界。
      const y = (row + 0.5) * lineHeight;
      if (line instanceof HTMLElement && (line.offsetTop > y || line.offsetTop + line.offsetHeight <= y)) continue;
      range.selectNodeContents(line);
      for (const rect of range.getClientRects()) {
        const middle = (row + 0.5) * lineHeight * scale + bounds.top;
        const cursor = indent * scale + bounds.left;
        if (rect.top <= middle && middle < rect.bottom && rect.left <= cursor && cursor < rect.right) {
          indent = Math.ceil((rect.right - bounds.left) / scale) + 2;
          if (indent > paperWidth - 23) {
            row++;
            indent = 0;
          }
        }
      }
    }
    positionText(draft, row, indent);
    draft.hidden = false;
    fitSheet();
    draft.focus({ preventScroll: true });
    draft.scrollIntoView({ block: 'nearest' });
  }

  function nextLine() {
    const nextRow = row + Math.max(1, Math.round(draft.offsetHeight / lineHeight));
    if (commit()) startWriting({ x: 0, y: nextRow * lineHeight });
  }

  draft.addEventListener('compositionstart', () => { composing = true; });
  draft.addEventListener('compositionend', () => {
    composing = false;
    if (document.activeElement !== draft) queueMicrotask(commit);
  });
  draft.addEventListener('input', fitSheet);
  draft.addEventListener('keydown', event => {
    if (composing || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      nextLine();
    }
  });
  draft.addEventListener('beforeinput', event => {
    if (!composing && (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak')) {
      event.preventDefault();
      nextLine();
    }
  });
  draft.addEventListener('blur', commit);
  window.addEventListener('pagehide', commit);
  window.addEventListener('beforeunload', event => {
    if (!commit()) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  sheet.addEventListener('keydown', event => {
    if (event.target === sheet && event.key === 'Enter') {
      event.preventDefault();
      sheet.dataset.tool = 'write';
      startWriting({ x: 0, y: ink.scrollHeight });
    }
  });

  const cancelDrawing = enableDrawing({
    sheet, marks, commit, startWriting, drawMark, save, fitSheet, renderMarks,
    getMarks: () => paper.marks,
  });

  window.addEventListener('notebook:before-page-change', event => {
    if (!commit()) event.preventDefault();
    else cancelDrawing();
  });

  const renderPhotos = enablePhotos({ sheet, tools, save, message, fitSheet, commit });
  renderPhotos(paper.photos);
  function refresh() {
    cancelDrawing();
    paper = repository.read();
    renderInk();
    renderPhotos(paper.photos);
  }
  let unsubscribe = repository.onExternalChange(refresh);
  window.addEventListener('pageshow', event => {
    if (event.persisted && !diary.hidden) refresh();
  });

  function clearPaper() {
    ink.replaceChildren();
    marks.replaceChildren();
    renderPhotos([]);
    paper = { writing: [], marks: [], photos: [] };
  }

  // 翻页时复用纸面和交互监听器，只切换数据来源。
  return function switchPage(next?: LocalPage) {
    unsubscribe();
    draft.hidden = true;
    draft.textContent = '';
    row = indent = 0;
    message('');
    sheet.inert = false;
    if (!next) {
      cancelDrawing();
      clearPaper();
      delete sheet.dataset.tool;
      return;
    }
    repository = createPaperRepository(next);
    unsubscribe = repository.onExternalChange(refresh);
    try {
      refresh();
    } catch {
      clearPaper();
      sheet.inert = true;
      message('无法读取本页，请检查浏览器存储设置。');
    }
  };
}
