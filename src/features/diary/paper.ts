// 以桌面纸面的宽度记坐标，缩放时文字、划痕和照片一起移动。
export const paperWidth = 582;
export const lineHeight = 40;

export interface Point {
  x: number;
  y: number;
}

export interface InkPoint extends Point {
  size?: number;
}

export interface Writing {
  x: number;
  row: number;
  text: string;
}

export interface Photo extends Point {
  id: string;
  width: number;
  ratio: number;
  angle: number;
}

export interface Paper {
  writing: Writing[];
  marks: InkPoint[][];
  photos: Photo[];
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function paperPoint(sheet: HTMLElement, event: MouseEvent): Point {
  const bounds = sheet.getBoundingClientRect();
  const scale = paperWidth / bounds.width;
  return {
    x: Math.round((event.clientX - bounds.left) * scale),
    y: Math.round((event.clientY - bounds.top) * scale),
  };
}

export function fitPhoto(photo: Photo) {
  const radians = photo.angle * Math.PI / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const rotatedWidth = cos + photo.ratio * sin;
  const rotatedHeight = sin + photo.ratio * cos;
  photo.width = clamp(photo.width, 64, (paperWidth - 32) / rotatedWidth);
  const margin = 14 + photo.width * rotatedWidth / 2;
  photo.x = clamp(photo.x, margin, paperWidth - margin);
  photo.y = Math.max(photo.y, 16 + photo.width * rotatedHeight / 2);
}

// 已落笔的点列不会原地改写。缓存包围盒，只切分橡皮附近的笔画。
const bounds = new WeakMap<Point[], { left: number; top: number; right: number; bottom: number }>();

export function strokeBounds(stroke: Point[]) {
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
  return box;
}

// 只有同向共线的中间点能无损省略，折返和首点笔宽必须保留。
export function extendsLine(points: InkPoint[], next: Point) {
  if (points.length < 2) return false;
  const a = points[points.length - 2];
  const b = points[points.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx * (next.y - b.y) === dy * (next.x - b.x)
    && dx * (next.x - b.x) + dy * (next.y - b.y) > 0;
}
