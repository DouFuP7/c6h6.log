import { strokeBounds, type InkPoint, type Point } from './paper';

// 每段线与橡皮圆相交时保留两侧，稀疏的旧轨迹也能从中间擦开。
function cutStroke(stroke: InkPoint[], center: Point, radius: number): InkPoint[][] {
  const pieces: InkPoint[][] = [];
  let start = 0;
  let entry: InkPoint | undefined;

  function keep(end: number, exit?: InkPoint) {
    const piece = stroke.slice(start, end);
    if (entry) piece.unshift(entry);
    if (exit) piece.push(exit);
    if (piece.length > 1) pieces.push(piece);
  }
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
    if (remaining <= 0 || t + span <= 0 || t - span >= 1) continue;
    const edge = (u: number) => ({ x: a.x + dx * u, y: a.y + dy * u });
    if (t - span > 0) keep(i, edge(t - span));
    else if (i - start > 1 || entry) keep(i);
    start = i;
    entry = t + span < 1 ? edge(t + span) : undefined;
  }
  if (!start) return [stroke];
  keep(stroke.length);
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
  const left = Math.min(from.x, to.x);
  const right = Math.max(from.x, to.x);
  const top = Math.min(from.y, to.y);
  const bottom = Math.max(from.y, to.y);
  // 每条笔迹只做一次拖动范围筛选，未命中时复用原数组。
  let result: InkPoint[][] | undefined;
  for (let index = 0; index < marks.length; index++) {
    const stroke = marks[index];
    const box = strokeBounds(stroke);
    const reach = radius + (stroke[0]?.size ?? 1.8) / 2;
    if (right < box.left - reach || left > box.right + reach
      || bottom < box.top - reach || top > box.bottom + reach) {
      result?.push(stroke);
      continue;
    }
    let pieces = [stroke];
    for (let i = 1; i <= steps && pieces.length; i++) {
      const center = { x: from.x + dx * i / steps, y: from.y + dy * i / steps };
      if (center.x < box.left - reach || center.x > box.right + reach
        || center.y < box.top - reach || center.y > box.bottom + reach) continue;
      pieces = pieces.length === 1
        ? cutStroke(pieces[0], center, reach)
        : pieces.flatMap(piece => cutStroke(piece, center, reach));
    }
    if (!result && pieces[0] !== stroke) result = marks.slice(0, index);
    if (result) for (const piece of pieces) result.push(piece);
  }
  return result ?? marks;
}
