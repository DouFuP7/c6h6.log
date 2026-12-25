import { clamp, paperPoint, paperWidth, fitPhoto } from './paper';
import type { Photo, Point } from './paper';
import type { PaperChange } from './paperRepository';
import { discardPhotos, saveOriginal } from './photoRepository';
import { createPhotoLoader, makePreview } from './photoPreview';

interface PhotoOptions {
  sheet: HTMLElement;
  tools: HTMLElement;
  save: (change: PaperChange) => boolean;
  message: (text: string) => void;
  fitSheet: () => void;
  commit: () => boolean;
}

function position(frame: HTMLElement, photo: Photo) {
  frame.style.left = photo.x + 'px';
  frame.style.top = photo.y + 'px';
  frame.style.width = photo.width + 'px';
  frame.style.height = photo.width * photo.ratio + 'px';
  frame.style.transform = 'translate(-50%, -50%) rotate(' + photo.angle + 'deg)';
}

export function enablePhotos({ sheet, tools, save, message, fitSheet, commit }: PhotoOptions) {
  const layer = sheet.querySelector<HTMLElement>('.diary-photos')!;
  const picker = tools.querySelector<HTMLInputElement>('input')!;
  const loader = createPhotoLoader(message);
  const frames = new Map<string, { frame: HTMLElement; update: (next: Photo) => void }>();
  let revision = 0;

  function detach(id: string) {
    const frame = frames.get(id)?.frame;
    if (!frame) return;
    loader.release(frame.querySelector('img')!);
    frame.remove();
    frames.delete(id);
  }

  function attach(photo: Photo, file?: Blob, preview?: Blob | null) {
    const frame = document.createElement('div');
    frame.className = 'pinned-photo';
    frame.tabIndex = 0;
    frame.setAttribute('aria-label', '照片，拖动可移动，方向键微调');
    frame.innerHTML = `
      <img draggable="false" alt="日记照片">
      <button type="button" class="photo-turn" aria-label="旋转照片" title="拖动旋转，点击转 15°">↻</button>
      <button type="button" class="photo-scale" aria-label="缩放照片" title="拖动缩放，点击放大">⤡</button>
      <button type="button" class="photo-remove" aria-label="移除照片" title="移除照片">×</button>
    `;
    function update(next: Photo) {
      photo = next;
      position(frame, photo);
    }
    frames.set(photo.id, { frame, update });
    position(frame, photo);
    layer.append(frame);
    const image = frame.querySelector('img')!;
    if (!file) {
      frame.style.visibility = 'hidden';
      image.addEventListener('load', () => { frame.style.visibility = ''; }, { once: true });
    }
    loader.observe(image, photo.id, file, preview);

    function persist(next: Photo) {
      const saved = save(paper => {
        const index = paper.photos.findIndex(item => item.id === photo.id);
        if (index < 0) throw new Error('照片已移除');
        const photos = paper.photos.slice();
        photos[index] = next;
        return { photos };
      });
      if (saved) photo = next;
      position(frame, photo);
      fitSheet();
    }

    frame.querySelector('.photo-remove')!.addEventListener('click', () => {
      if (!window.confirm('从这页取下照片？')) return;
      if (!save(({ photos }) => ({ photos: photos.filter(item => item.id !== photo.id) }))) return;
      detach(photo.id);
      fitSheet();
      discardPhotos(new Set([photo.id])).catch(() => message('照片已取下，未能清理本地原图。'));
    });

    frame.addEventListener('pointerdown', event => {
      const target = event.target as HTMLElement;
      if (!event.isPrimary || event.button !== 0 || target.closest('.photo-remove')) return;
      event.preventDefault();
      frame.focus({ preventScroll: true });
      frame.setPointerCapture(event.pointerId);
      const start = paperPoint(sheet, event);
      const turning = target.classList.contains('photo-turn');
      const sizing = target.classList.contains('photo-scale');
      const initial = { ...photo };
      let next = { ...photo };
      let moved = false;

      function move(e: PointerEvent) {
        if (event.pointerId !== e.pointerId) return;
        const cursor = paperPoint(sheet, e);
        const dx = cursor.x - start.x;
        const dy = cursor.y - start.y;
        if (!moved && Math.hypot(dx, dy) < 3) return;
        moved = true;
        next = { ...initial };
        if (turning) {
          const from = Math.atan2(start.y - initial.y, start.x - initial.x);
          const to = Math.atan2(cursor.y - initial.y, cursor.x - initial.x);
          next.angle = initial.angle + (to - from) * 180 / Math.PI;
        } else if (sizing) {
          const factor = Math.hypot(cursor.x - initial.x, cursor.y - initial.y)
            / Math.max(1, Math.hypot(start.x - initial.x, start.y - initial.y));
          next.width = initial.width * factor;
        } else {
          next.x = initial.x + dx;
          next.y = clamp(initial.y + dy, 0, sheet.clientHeight);
        }
        fitPhoto(next);
        position(frame, next);
      }

      function finish(e: PointerEvent) {
        if (event.pointerId !== e.pointerId) return;
        frame.removeEventListener('pointermove', move);
        frame.removeEventListener('pointerup', finish);
        frame.removeEventListener('lostpointercapture', finish);
        if (e.type !== 'pointerup') {
          position(frame, photo);
          return;
        }
        move(e);
        if (!moved && turning) next.angle += 15;
        if (!moved && sizing) next.width *= 1.1;
        fitPhoto(next);
        if (moved || turning || sizing) persist(next);
      }

      frame.addEventListener('pointermove', move);
      frame.addEventListener('pointerup', finish);
      frame.addEventListener('lostpointercapture', finish);
    });

    frame.addEventListener('keydown', event => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const next = { ...photo };
      switch (event.key) {
        case 'ArrowLeft': next.x -= 5; break;
        case 'ArrowRight': next.x += 5; break;
        case 'ArrowUp': next.y -= 5; break;
        case 'ArrowDown': next.y += 5; break;
        case '+': case '=': next.width *= 1.1; break;
        case '-': next.width /= 1.1; break;
        case 'r': case 'R': next.angle += event.shiftKey ? -15 : 15; break;
        default: return;
      }
      event.preventDefault();
      fitPhoto(next);
      persist(next);
    });

    frame.addEventListener('click', event => {
      if (event.detail !== 0) return;
      const target = event.target as HTMLElement;
      const next = { ...photo };
      if (target.classList.contains('photo-turn')) next.angle += 15;
      else if (target.classList.contains('photo-scale')) next.width *= 1.1;
      else return;
      fitPhoto(next);
      persist(next);
    });
  }

  async function pinFiles(files: File[], at: Point) {
    if (!commit()) return;
    const started = revision;
    if (!files.length) message('请拖入本地图片文件。');
    for (const [index, file] of files.entries()) {
      const url = URL.createObjectURL(file);
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        if (started !== revision) return;
        const ratio = clamp(image.naturalHeight / image.naturalWidth, 0.35, 3);
        const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
        const photo: Photo = {
          id, ratio, width: Math.min(190, 238 / ratio),
          x: at.x + index * 32, y: at.y + index * 34, angle: index % 2 ? 3 : -3,
        };
        fitPhoto(photo);
        const [preview] = await Promise.all([makePreview(file, image), saveOriginal(id, file)]);
        if (started !== revision || !save(({ photos }) => ({ photos: [...photos, photo] }))) {
          await discardPhotos(new Set([id]));
          return;
        }
        attach(photo, file, preview);
        fitSheet();
        frames.get(id)?.frame.focus({ preventScroll: true });
        message('拖动照片移动 · 右上角旋转 · 右下角缩放');
      } catch {
        if (started === revision) message('照片未能钉上，请检查图片格式和本地存储空间。');
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  }

  function defaultPoint(): Point {
    const bounds = sheet.getBoundingClientRect();
    const center = (Math.max(bounds.top, 0) + Math.min(bounds.bottom, window.innerHeight)) / 2;
    return { x: paperWidth / 2, y: (center - bounds.top) * paperWidth / bounds.width };
  }

  tools.querySelector('button')!.addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => {
    const files = Array.from(picker.files ?? []);
    picker.value = '';
    if (!tools.hidden && files.length) pinFiles(files, defaultPoint());
  });
  // 文件掉在页边时，避免浏览器直接打开文件而离开日记。
  function guardFileDrop(event: DragEvent) {
    if (!tools.hidden && event.dataTransfer?.types.includes('Files')) event.preventDefault();
  }
  document.addEventListener('dragover', guardFileDrop);
  document.addEventListener('drop', guardFileDrop);
  sheet.addEventListener('dragover', event => {
    event.preventDefault();
    sheet.classList.add('is-dropping');
  });
  sheet.addEventListener('dragleave', event => {
    if (!sheet.contains(event.relatedTarget as Node | null)) sheet.classList.remove('is-dropping');
  });
  sheet.addEventListener('drop', event => {
    event.preventDefault();
    sheet.classList.remove('is-dropping');
    pinFiles(Array.from(event.dataTransfer?.files ?? []), paperPoint(sheet, event));
  });
  document.addEventListener('paste', event => {
    if (tools.hidden || document.querySelector('dialog[open]')) return;
    const files = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault();
    pinFiles(files, defaultPoint());
  });

  return function renderPhotos(photos: Photo[]) {
    revision++;
    const ids = new Set(photos.map(photo => photo.id));
    for (const id of frames.keys()) {
      if (!ids.has(id)) detach(id);
    }
    for (const photo of photos) {
      const current = frames.get(photo.id);
      if (current) current.update(photo);
      else attach(photo);
    }
  };
}
