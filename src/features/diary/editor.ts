import type { LocalPage } from '@/services/localPages';
import { clamp, lineHeight, paperWidth } from './paper';
import type { Paper, Point, Writing } from './paper';
import { createPaperRepository } from './paperRepository';
import { enableDrawing } from './drawing';
import { enablePhotos } from './photos';

export function openDiary(diary: HTMLElement, page: LocalPage) {
  const sheet = diary.querySelector<HTMLElement>('.diary-sheet')!;
  const ink = sheet.querySelector<HTMLElement>('.diary-ink')!;
  const marks = sheet.querySelector<SVGSVGElement>('.diary-marks')!;
  const draft = sheet.querySelector<HTMLElement>('.diary-draft')!;
  const tools = document.querySelector<HTMLElement>('.diary-tools')!;
  const status = tools.querySelector('span')!;
  const hint = status.textContent;
  tools.hidden = false;

  function message(text: string) {
    status.textContent = text || hint;
  }

  const repository = createPaperRepository(page);
  let paper: Paper;
  try {
    paper = repository.read();
  } catch {
    message('无法读取本页，请检查浏览器存储设置。');
    return;
  }

  function save(change: (next: Paper) => void) {
    try {
      paper = repository.update(change);
      message('');
      return true;
    } catch {
      message('本次改动未保存，请检查浏览器存储空间。');
      return false;
    }
  }

  function fitSheet() {
    const scale = diary.clientWidth / paperWidth;
    if (!scale) return;
    const lastWriting = Math.max(ink.scrollHeight, draft.hidden ? 0 : draft.offsetTop + draft.offsetHeight);
    const lastPhoto = paper.photos.reduce((bottom, photo) =>
      Math.max(bottom, photo.y + Math.hypot(photo.width, photo.width * photo.ratio) / 2), 0);
    const lastMark = paper.marks.reduce((bottom, points) =>
      points.reduce((max, point) => Math.max(max, point.y), bottom), 0);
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

  function drawMark(points: Point[]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    path.setAttribute('points', points.map(point => point.x + ',' + point.y).join(' '));
    marks.append(path);
    return path;
  }

  function renderInk() {
    ink.replaceChildren();
    marks.replaceChildren();
    paper.writing.forEach(write);
    paper.marks.forEach(drawMark);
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
      if (!save(next => next.writing.push(entry))) {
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
    for (const line of ink.children) {
      const range = document.createRange();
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
      startWriting({ x: 0, y: ink.scrollHeight });
    }
  });

  enableDrawing({
    sheet, marks, commit, startWriting, drawMark,
    saveMark(points) {
      const saved = save(next => next.marks.push(points));
      if (saved) fitSheet();
      return saved;
    },
  });

  const renderPhotos = enablePhotos({ sheet, tools, save, message, fitSheet, commit });
  renderPhotos(paper.photos);
  function refresh() {
    paper = repository.read();
    renderInk();
    renderPhotos(paper.photos);
  }
  repository.onExternalChange(refresh);
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh();
  });
}
