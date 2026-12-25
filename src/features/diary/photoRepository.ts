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

export async function discardPhotos(ids: Set<string>) {
  if (!ids.size) return;
  const db = await openPhotos();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('photos', 'readwrite');
    const store = transaction.objectStore('photos');
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    for (const id of ids) store.delete(id);
  });
}
