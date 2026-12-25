// 以桌面纸面的宽度记坐标，缩放时文字、划痕和照片一起移动。
export const paperWidth = 582;
export const lineHeight = 40;

export interface Point {
  x: number;
  y: number;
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
  marks: Point[][];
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

// 图像原件独立保存，移动或旋转时只需写回纸面坐标。
let database: Promise<IDBDatabase> | undefined;

function openPhotos() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('c6h6.log:photos', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('photos');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return database;
}

export async function photoFile(id: string, action: 'read' | 'write' | 'remove', file?: Blob) {
  const db = await openPhotos();
  return new Promise<Blob | undefined>((resolve, reject) => {
    const transaction = db.transaction('photos', action === 'read' ? 'readonly' : 'readwrite');
    const store = transaction.objectStore('photos');
    const request = action === 'read' ? store.get(id)
      : action === 'remove' ? store.delete(id) : store.put(file, id);
    transaction.oncomplete = () => resolve(action === 'read' ? request.result : undefined);
    transaction.onabort = () => reject(transaction.error);
  });
}
