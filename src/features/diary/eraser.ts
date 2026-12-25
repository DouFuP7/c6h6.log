import type { InkPoint, Point } from './paper';

// 已落笔的点列不会原地改写。缓存包围盒，只切分橡皮附近的笔画。
const bounds = new WeakMap<Point[], { left: number; top: number; right: number; bottom: number }>();

function nearby(stroke: Point[], center: Point, radius: number) {
  let box = bounds.get(stroke);
  if (!box) {
    box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const point of stroke) {
      box.left = Math.min(box.left, point.x);
      box.right = Math.max(box.right, point.x);
      box.top = Math.min(box.top, point.y);
      box.bottom = Math.max(box.bottom, point.y);
    }
    bounds.set(stroke, box);
  }
  return center.x >= box.left - radius && center.x <= box.right + radius
    && center.y >= box.top - radius && center.y <= box.bottom + radius;
}

// 每段线与橡皮圆相交时保留两侧，稀疏的旧轨迹也能从中间擦开。
function cutStroke(stroke: InkPoint[], center: Point, radius: number): InkPoint[][] {
  const pieces: InkPoint[][] = [];
  let piece: InkPoint[] = [];
  let changed = false;
  for (let i = 1; i < stroke.length; i++) {
    const a = stroke[i - 1];
    const b = stroke[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    const x = center.x - a.x;
    const y = center.y - a.y;
    const t = length2 ? (x * dx + y * dy) / length2 : 0;
    const remaining = radius ** 2 - (x - t * dx) ** 2 - (y - t * dy) ** 2;
    const span = length2 ? Math.sqrt(Math.max(0, remaining) / length2) : 1;
    if (!piece.length) piece.push(a);
    if (remaining <= 0 || t + span <= 0 || t - span >= 1) {
      piece.push(b);
      continue;
    }
    changed = true;
    const edge = (u: number) => ({ x: a.x + dx * u, y: a.y + dy * u });
    if (t - span > 0) piece.push(edge(t - span));
    if (piece.length > 1) pieces.push(piece);
    piece = t + span < 1 ? [edge(t + span), b] : [];
  }
  if (!changed) return [stroke];
  if (piece.length > 1) pieces.push(piece);
  const size = stroke[0].size;
  if (size) {
    for (const part of pieces) part[0] = { ...part[0], size };
  }
  return pieces;
}

export function eraseAlong(marks: InkPoint[][], from: Point, to: Point, radius: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (radius / 2)));
  for (let i = 1; i <= steps; i++) {
    const center = { x: from.x + dx * i / steps, y: from.y + dy * i / steps };
    const next = marks.flatMap(stroke => {
      // 切口两端有圆头，补偿半个笔宽，避免粗笔迹在小橡皮下重新接上。
      const reach = radius + (stroke[0]?.size ?? 1.8) / 2;
      return nearby(stroke, center, reach) ? cutStroke(stroke, center, reach) : [stroke];
    });
    if (next.length !== marks.length || next.some((stroke, index) => stroke !== marks[index])) marks = next;
  }
  return marks;
}
