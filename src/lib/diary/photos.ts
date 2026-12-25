import { clamp, paperPoint, paperWidth, photoFile } from './paper';
import type { Paper, Photo, Point } from './paper';

interface PhotoOptions {
  sheet: HTMLElement;
  tools: HTMLElement;
  save: (change: (paper: Paper) => void) => boolean;
  message: (text: string) => void;
  fitSheet: () => void;
  commit: () => boolean;
}

function fitPhoto(photo: Photo) {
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
  const frames = new Map<string, HTMLElement>();

  function detach(id: string) {
    const frame = frames.get(id);
    const src = frame?.querySelector('img')?.src;
    if (src) URL.revokeObjectURL(src);
    frame?.remove();
    frames.delete(id);
  }

  function attach(photo: Photo, file: Blob) {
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
    frame.querySelector('img')!.src = URL.createObjectURL(file);
    frames.set(photo.id, frame);
    position(frame, photo);
    layer.append(frame);

    function persist(next: Photo) {
      const saved = save(paper => {
        const index = paper.photos.findIndex(item => item.id === photo.id);
        if (index < 0) throw new Error('照片已移除');
        paper.photos[index] = next;
      });
      if (saved) photo = next;
      position(frame, photo);
      fitSheet();
    }

    frame.querySelector('.photo-remove')!.addEventListener('click', () => {
      if (!window.confirm('从这页取下照片？')) return;
      if (!save(next => { next.photos = next.photos.filter(item => item.id !== photo.id); })) return;
      detach(photo.id);
      fitSheet();
      photoFile(photo.id, 'remove').catch(() => message('照片已取下，未能清理本地原图。'));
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
    if (!files.length) message('请拖入本地图片文件。');
    for (const [index, file] of files.entries()) {
      const url = URL.createObjectURL(file);
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const ratio = clamp(image.naturalHeight / image.naturalWidth, 0.35, 3);
        const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
        const photo: Photo = {
          id, ratio, width: Math.min(190, 238 / ratio),
          x: at.x + index * 32, y: at.y + index * 34, angle: index % 2 ? 3 : -3,
        };
        fitPhoto(photo);
        await photoFile(id, 'write', file);
        if (!save(next => next.photos.push(photo))) {
          await photoFile(id, 'remove');
          return;
        }
        attach(photo, file);
        fitSheet();
        frames.get(id)?.focus({ preventScroll: true });
        message('拖动照片移动 · 右上角旋转 · 右下角缩放');
      } catch {
        message('照片未能钉上，请检查图片格式和本地存储空间。');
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
    if (files.length) pinFiles(files, defaultPoint());
  });
  // 文件掉在页边时，避免浏览器直接打开文件而离开日记。
  function guardFileDrop(event: DragEvent) {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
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
    if (document.querySelector('dialog[open]')) return;
    const files = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault();
    pinFiles(files, defaultPoint());
  });

  let revision = 0;
  return function renderPhotos(photos: Photo[]) {
    const current = ++revision;
    for (const id of frames.keys()) detach(id);
    for (const photo of photos) {
      photoFile(photo.id, 'read').then(file => {
        if (revision !== current) return;
        if (file) attach(photo, file);
        else message('部分照片的原图在本地已找不到。');
      }).catch(() => message('无法读取本地照片。'));
    }
  };
}
