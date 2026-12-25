import { clamp, extendsLine, paperPoint, paperWidth } from './paper';
import { enableToolSizes } from './toolSizes';
import type { PaperChange } from './paperRepository';
import type { InkPoint, Point } from './paper';
import { eraseAlong } from './eraser';

interface DrawingOptions {
  sheet: HTMLElement;
  marks: SVGSVGElement;
  commit: () => boolean;
  startWriting: (point: Point) => void;
  drawMark: (points: InkPoint[]) => SVGPolylineElement;
  getMarks: () => InkPoint[][];
  renderMarks: (strokes: InkPoint[][]) => void;
  save: (change: PaperChange) => boolean;
  fitSheet: () => void;
}

export function enableDrawing(options: DrawingOptions) {
  const { sheet, marks, commit, startWriting, drawMark, getMarks, renderMarks, save, fitSheet } = options;
  const hold = document.querySelector<HTMLElement>('.tool-hold')!;
  const wheel = document.querySelector<HTMLElement>('.tool-wheel')!;
  const buttons = wheel.querySelectorAll<HTMLButtonElement>('button');
  const { sizes, handles, cancel: cancelSize } = enableToolSizes(wheel, sheet, select);
  let endGesture: ((keepStroke: boolean) => void) | undefined;

  function select(tool = 'write') {
    sheet.dataset.tool = tool;
    wheel.hidden = true;
    sheet.focus({ preventScroll: true });
  }

  function open(x: number, y: number) {
    wheel.style.left = clamp(x, 116, window.innerWidth - 116) + 'px';
    wheel.style.top = clamp(y, 116, window.innerHeight - 94) + 'px';
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === (sheet.dataset.tool ?? 'write')));
    }
    wheel.hidden = false;
    wheel.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  for (const button of buttons) button.addEventListener('click', () => select(button.dataset.tool));

  function cancel(keepStroke = false) {
    cancelSize();
    endGesture?.(keepStroke);
    wheel.hidden = true;
  }

  window.addEventListener('blur', () => cancel(true));
  window.addEventListener('pagehide', () => cancel(true));
  document.addEventListener('pointerdown', event => {
    if (!wheel.contains(event.target as Node)) wheel.hidden = true;
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      if (!wheel.hidden || endGesture) {
        cancel();
        sheet.focus({ preventScroll: true });
      } else if (sheet.dataset.tool && sheet.dataset.tool !== 'write' && !document.querySelector('dialog[open]')) {
        select();
      }
    }
    if (event.target === sheet && event.key === 'F10' && event.shiftKey) {
      event.preventDefault();
      const rect = sheet.getBoundingClientRect();
      open(rect.left + rect.width / 2, (Math.max(0, rect.top) + Math.min(innerHeight, rect.bottom)) / 2);
    }
  });

  sheet.addEventListener('contextmenu', event => {
    if (endGesture || !wheel.hidden) event.preventDefault();
  });
  sheet.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || !wheel.hidden
      || (event.target as Element).closest('.pinned-photo')) return;
    event.preventDefault();
    // 上一笔若漏掉了松手事件，先收笔，避免挡住下一次按下。
    endGesture?.(true);
    if (!commit()) return;
    sheet.setPointerCapture(event.pointerId);
    const tool = sheet.dataset.tool ?? 'write';
    const start = paperPoint(sheet, event);
    const points: InkPoint[] = [tool === 'pen' ? { ...start, size: sizes.pen } : start];
    const initial = getMarks();
    let strokes = initial;
    let last = start;
    let dragging = false;
    let choosing = false;
    let movedOnWheel = false;
    let aimed: HTMLButtonElement | null = null;
    let preview: SVGPolylineElement | undefined;

    hold.style.left = event.clientX + 'px';
    hold.style.top = event.clientY + 'px';
    hold.hidden = false;
    const timer = window.setTimeout(() => {
      hold.hidden = true;
      preview?.remove();
      choosing = true;
      open(event.clientX, event.clientY);
    }, 1000);

    let pendingFrame = 0;
    function flushEraser() {
      pendingFrame = 0;
      renderMarks(strokes);
    }

    function erase(point: Point) {
      const next = eraseAlong(strokes, last, point, sizes.eraser / 2);
      if (next !== strokes && !pendingFrame) pendingFrame = requestAnimationFrame(flushEraser);
      strokes = next;
      last = point;
    }

    function track(sample: PointerEvent, bounds: DOMRect) {
      // 5px 只用于区分长按与拖动。短笔画也要保留起点和末点。
      if (!dragging && Math.hypot(sample.clientX - event.clientX, sample.clientY - event.clientY) >= 5) {
        dragging = true;
        clearTimeout(timer);
        hold.hidden = true;
        if (tool === 'eraser') erase(start);
      }
      if (tool === 'write' || (tool === 'eraser' && !dragging)) return;
      const point = paperPoint(sheet, sample, bounds);
      point.x = clamp(point.x, 0, paperWidth);
      point.y = clamp(point.y, 0, sheet.clientHeight);
      if (point.x === last.x && point.y === last.y) return;
      if (tool === 'eraser') return erase(point);

      last = point;
      if (!preview) {
        points.push(point);
        preview = drawMark(points);
        return;
      }
      const vertex = marks.createSVGPoint();
      vertex.x = point.x;
      vertex.y = point.y;
      if (extendsLine(points, point)) {
        points[points.length - 1] = point;
        preview.points.replaceItem(vertex, points.length - 1);
      } else {
        points.push(point);
        preview.points.appendItem(vertex);
      }
    }

    function move(e: PointerEvent) {
      if (e.pointerId !== event.pointerId) return;
      if (e.type === 'pointermove' && !(e.buttons & 1)) {
        endGesture?.(true);
        return;
      }
      if (choosing) {
        // 原地松手只展开轮盘。滑出起点后，回到圆心也能选中「写字」。
        if (!movedOnWheel) {
          if (Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 12) return;
          movedOnWheel = true;
        }
        aimed?.classList.remove('aimed');
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        const slider = hit?.closest('[data-size]');
        const adjust = slider && handles.get(slider);
        if (adjust) {
          // 长按后直接滑到外圈，交给滑块接管这一次按压。
          aimed = null;
          cleanup();
          adjust(e);
          return;
        }
        aimed = hit?.closest<HTMLButtonElement>('.tool-wheel button') ?? null;
        aimed?.classList.add('aimed');
        return;
      }
      const bounds = sheet.getBoundingClientRect();
      if (tool === 'pen' && e.type === 'pointermove') {
        // 快速折返时，浏览器可能把多个采样合并成一次移动事件。
        for (const sample of e.getCoalescedEvents?.() ?? []) track(sample, bounds);
      }
      track(e, bounds);
    }

    function cleanup() {
      clearTimeout(timer);
      cancelAnimationFrame(pendingFrame);
      hold.hidden = true;
      aimed?.classList.remove('aimed');
      sheet.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', interrupt, true);
      sheet.removeEventListener('lostpointercapture', interrupt);
      endGesture = undefined;
    }

    function saveStroke() {
      if (points.length === 1) {
        points.push(start);
        preview = drawMark(points);
      }
      if (!save(current => ({ marks: [...current.marks, points] }))) preview?.remove();
      fitSheet();
    }

    function stop(keepStroke: boolean) {
      cleanup();
      // 中断事件的坐标可能无效，只保留已经画出的轨迹。
      if (keepStroke && tool === 'pen' && dragging && preview) return saveStroke();
      preview?.remove();
      if (strokes !== initial) renderMarks(getMarks());
      wheel.hidden = true;
    }

    function interrupt(e: PointerEvent) {
      if (e.pointerId !== event.pointerId) return;
      if (e.type === 'lostpointercapture' && e.target !== sheet) return;
      stop(true);
    }

    function finish(e: PointerEvent) {
      if (e.pointerId !== event.pointerId) return;
      move(e);
      if (!endGesture) return;
      if (!choosing && !dragging && tool === 'eraser') erase(start);
      cleanup();
      if (choosing) {
        if (aimed) select(aimed.dataset.tool);
        return;
      }
      if (tool === 'write') {
        if (!dragging) startWriting(start);
        return;
      }
      if (tool === 'pen') return saveStroke();
      if (strokes === initial) return;
      if (!save(current => {
        if (current.marks !== initial) throw new Error('纸面已更新');
        return { marks: strokes };
      })) renderMarks(getMarks());
      else if (pendingFrame) flushEraser();
      fitSheet();
    }

    endGesture = stop;
    sheet.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', interrupt, true);
    sheet.addEventListener('lostpointercapture', interrupt);
  });

  return cancel;
}
