import { clamp, paperPoint, paperWidth } from './paper';
import type { Point } from './paper';

interface DrawingOptions {
  sheet: HTMLElement;
  marks: SVGSVGElement;
  commit: () => boolean;
  startWriting: (point: Point) => void;
  drawMark: (points: Point[]) => SVGPolylineElement;
  saveMark: (points: Point[]) => boolean;
}

export function enableDrawing(options: DrawingOptions) {
  const { sheet, marks, commit, startWriting, drawMark, saveMark } = options;

  // 同一手势按位移区分点击与划线，轻微手抖不落墨。
  sheet.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || (event.target as Element).closest('.pinned-photo')) return;
    event.preventDefault();
    if (!commit()) return;
    sheet.setPointerCapture(event.pointerId);
    const points = [paperPoint(sheet, event)];
    let preview: SVGPolylineElement | undefined;

    function move(e: PointerEvent) {
      if (e.pointerId !== event.pointerId) return;
      if (!preview && Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 5) return;
      const point = paperPoint(sheet, e);
      point.x = clamp(point.x, 0, paperWidth);
      point.y = clamp(point.y, 0, sheet.clientHeight);
      const last = points[points.length - 1];
      if (Math.hypot(point.x - last.x, point.y - last.y) < 2) return;
      preview ??= drawMark(points);
      points.push(point);
      const vertex = marks.createSVGPoint();
      vertex.x = point.x;
      vertex.y = point.y;
      preview.points.appendItem(vertex);
    }

    function finish(e: PointerEvent) {
      if (e.pointerId !== event.pointerId) return;
      sheet.removeEventListener('pointermove', move);
      sheet.removeEventListener('pointerup', finish);
      sheet.removeEventListener('lostpointercapture', finish);
      if (e.type !== 'pointerup') {
        preview?.remove();
        return;
      }
      move(e);
      if (!preview) startWriting(points[0]);
      else if (!saveMark(points)) preview.remove();
    }

    sheet.addEventListener('pointermove', move);
    sheet.addEventListener('pointerup', finish);
    sheet.addEventListener('lostpointercapture', finish);
  });
}
