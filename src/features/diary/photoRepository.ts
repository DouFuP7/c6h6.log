// 图像原件独立保存，移动或旋转时只需写回纸面坐标。
let database: Promise<IDBDatabase> | undefined;

function openPhotos() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('c6h6.log:photos', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('photos');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        database = undefined;
        reject(request.error);
      };
    });
  }
  return database;
}

// 字符串键仍然只存原图，数组键与任何旧 ID 都不会冲突。
function previewKey(id: string) {
  return ['preview', id];
}

export async function readPhoto(id: string, preview = false) {
  const db = await openPhotos();
  return new Promise<Blob | undefined>((resolve, reject) => {
    const store = db.transaction('photos').objectStore('photos');
    const request = store.get(preview ? previewKey(id) : id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function writePhotos(change: (store: IDBObjectStore) => void) {
  const db = await openPhotos();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('photos', 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    change(transaction.objectStore('photos'));
  });
}

export function saveOriginal(id: string, file: Blob) {
  return writePhotos(store => store.put(file, id));
}

export function cachePreview(id: string, preview: Blob) {
  return writePhotos(store => {
    // 生成缩略图期间可能已取下照片，在同一事务里确认原图还在。
    const source = store.getKey(id);
    source.onsuccess = () => {
      if (source.result !== undefined) store.put(preview, previewKey(id));
    };
  });
}

export async function discardPhotos(ids: Set<string>) {
  if (!ids.size) return;
  await writePhotos(store => {
    for (const id of ids) {
      store.delete(id);
      store.delete(previewKey(id));
    }
  });
}
