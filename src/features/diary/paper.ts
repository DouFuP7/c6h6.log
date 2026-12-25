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
