import { cachePreview, readPhoto } from './photoRepository';

const maxEdge = 1024;

// 仅对可确定为静态的照片生成预览。遇到动图、未知格式或过长的头信息时沿用原图。
async function canResize(file: Blob) {
  if (file.type === 'image/jpeg') return true;
  if (file.type === 'image/webp') {
    const header = new DataView(await file.slice(0, 21).arrayBuffer());
    return header.getUint32(12) !== 0x56503858 || !(header.getUint8(20) & 2); // VP8X 动画位
  }
  if (file.type !== 'image/png') return false;
  const header = new DataView(await file.slice(0, 65536).arrayBuffer());
  for (let offset = 8; offset + 8 <= header.byteLength; offset += header.getUint32(offset) + 12) {
    const type = header.getUint32(offset + 4);
    if (type === 0x6163544c) return false; // acTL
    if (type === 0x49444154) return true; // IDAT
  }
  return false;
}

export async function makePreview(file: Blob, image: HTMLImageElement): Promise<Blob | null> {
  const scale = maxEdge / Math.max(image.naturalWidth, image.naturalHeight);
  if (scale >= 1) return null;
  const canvas = document.createElement('canvas');
  try {
    if (!await canResize(file)) return null;
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.92));
  } catch {
    return null;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

function setImage(image: HTMLImageElement, file: Blob) {
  const previous = image.src;
  image.src = URL.createObjectURL(file);
  if (previous) URL.revokeObjectURL(previous);
}

export function createPhotoLoader(message: (text: string) => void) {
  // 大图首次生成缩略图时排队解码，已缓存的照片直接显示。
  let decoding = Promise.resolve();

  // 放大超过预览分辨率时再取原图。同一张照片只升级一次，拖动时不读布局。
  const resolution = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      if (!(target instanceof HTMLImageElement) || !target.isConnected) continue;
      if (Math.max(contentRect.width, contentRect.height) * window.devicePixelRatio <= maxEdge) continue;
      resolution.unobserve(target);
      readPhoto(target.dataset.photoId!).then(file => {
        if (file && target.isConnected) setImage(target, file);
      }).catch(() => {}); // 原图临时不可读时保留可用的预览。
    }
  });

  function showPreview(image: HTMLImageElement, preview: Blob) {
    setImage(image, preview);
    resolution.observe(image);
    cachePreview(image.dataset.photoId!, preview).catch(() => {});
  }

  async function load(image: HTMLImageElement) {
    const id = image.dataset.photoId!;
    try {
      const preview = await readPhoto(id, true).catch(() => undefined);
      if (!image.isConnected) return;
      if (preview) {
        setImage(image, preview);
        try {
          await image.decode();
          if (image.isConnected) resolution.observe(image);
          return;
        } catch {
          if (!image.isConnected) return;
        }
      }

      decoding = decoding.then(async () => {
        if (!image.isConnected) return;
        const file = await readPhoto(id);
        if (!image.isConnected) return;
        if (!file) {
          message('部分照片的原图在本地已找不到。');
          return;
        }
        setImage(image, file);
        await image.decode();
        if (!image.isConnected) return;
        const result = await makePreview(file, image);
        if (result && image.isConnected) showPreview(image, result);
      }).catch(() => {
        if (image.isConnected) message('无法读取本地照片。');
      });
    } catch {
      if (image.isConnected) message('无法读取本地照片。');
    }
  }

  const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries, source) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      source.unobserve(entry.target);
      if (entry.target instanceof HTMLImageElement && entry.target.isConnected) load(entry.target);
    }
  }, { rootMargin: '400px' });

  return {
    observe(image: HTMLImageElement, id: string, file?: Blob, preview?: Blob | null) {
      image.dataset.photoId = id;
      if (preview) showPreview(image, preview);
      else if (file) setImage(image, file);
      else if (observer) observer.observe(image);
      else load(image);
    },
    release(image: HTMLImageElement) {
      observer?.unobserve(image);
      resolution.unobserve(image);
      if (image.src) URL.revokeObjectURL(image.src);
      image.removeAttribute('src');
    },
  };
}
