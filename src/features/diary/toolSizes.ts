import { clamp, paperWidth } from './paper';

export function enableToolSizes(wheel: HTMLElement, sheet: HTMLElement, select: (tool: string) => void) {
  const sizes = { pen: 1.8, eraser: 20 };
  const handles = new Map<Element, (event: PointerEvent) => void>();
  let cancelDrag: (() => void) | undefined;
  const center = wheel.querySelector<HTMLButtonElement>('[data-tool="write"]')!;

  function fitCursor() {
    const diameter = Math.round(sizes.eraser * sheet.getBoundingClientRect().width / paperWidth);
    const mid = Math.ceil(diameter / 2) + 1;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${mid * 2}" height="${mid * 2}"><circle cx="${mid}" cy="${mid}" r="${diameter / 2}" stroke="#823e28" fill="#f6f4ec" fill-opacity=".6"/></svg>`;
    sheet.style.setProperty('--eraser', `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${mid} ${mid}`);
  }
  new ResizeObserver(fitCursor).observe(sheet.parentElement!);

  for (const tool of ['pen', 'eraser'] as const) {
    const slider = wheel.querySelector<SVGGElement>(`[data-size="${tool}"]`)!;
    const fill = slider.querySelector<SVGPathElement>('.arc-fill')!;
    const knob = slider.querySelector('circle')!;
    const [min, max, step, start] = tool === 'pen' ? [0.6, 10, 0.2, -80] : [6, 48, 2, 10];
    slider.setAttribute('aria-valuemin', String(min));
    slider.setAttribute('aria-valuemax', String(max));
    let pointer: number | undefined;
    let original = sizes[tool];

    function set(value: number) {
      sizes[tool] = Number((Math.round(clamp(value, min, max) / step) * step).toFixed(1));
      const ratio = (sizes[tool] - min) / (max - min);
      const angle = (start + 70 * ratio) * Math.PI / 180;
      knob.setAttribute('cx', String(112 + 100 * Math.sin(angle)));
      knob.setAttribute('cy', String(112 - 100 * Math.cos(angle)));
      knob.setAttribute('r', String(4 + ratio * 4));
      fill.style.strokeDashoffset = String(100 - ratio * 100);
      slider.setAttribute('aria-valuenow', String(sizes[tool]));
      if (pointer !== undefined || slider === document.activeElement) center.textContent = String(sizes[tool]);
      if (tool === 'eraser') fitCursor();
    }

    function drag(event: PointerEvent) {
      if (pointer !== event.pointerId) return;
      const box = wheel.getBoundingClientRect();
      const angle = Math.atan2(event.clientX - box.left - box.width / 2,
        box.top + box.height / 2 - event.clientY) * 180 / Math.PI;
      set(min + (max - min) * (angle - start) / 70);
    }

    function cancel() {
      if (pointer === undefined) return;
      if (slider.hasPointerCapture(pointer)) slider.releasePointerCapture(pointer);
      pointer = undefined;
      cancelDrag = undefined;
      set(original);
      center.textContent = '写字';
    }

    function finish(event: PointerEvent) {
      if (pointer !== event.pointerId) return;
      // 外弧接管指针后，松手事件仍发给滑块。回到圆心时按实际位置选择写字。
      if (document.elementFromPoint(event.clientX, event.clientY) === center) {
        cancel();
        select('write');
        return;
      }
      drag(event);
      pointer = undefined;
      cancelDrag = undefined;
      center.textContent = '写字';
      select(tool);
    }

    function begin(event: PointerEvent) {
      original = sizes[tool];
      pointer = event.pointerId;
      cancelDrag = cancel;
      if (event.type === 'pointerup') return finish(event);
      slider.setPointerCapture(pointer);
      drag(event);
    }

    set(sizes[tool]);
    handles.set(slider, begin);
    slider.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      begin(event);
    });
    slider.addEventListener('pointermove', drag);
    slider.addEventListener('pointerup', finish);
    slider.addEventListener('pointercancel', cancel);
    slider.addEventListener('lostpointercapture', cancel);
    slider.addEventListener('focus', () => { center.textContent = String(sizes[tool]); });
    slider.addEventListener('blur', () => { center.textContent = '写字'; });
    slider.addEventListener('keydown', event => {
      switch (event.key) {
        case 'ArrowUp': case 'ArrowRight': set(sizes[tool] + step); break;
        case 'ArrowDown': case 'ArrowLeft': set(sizes[tool] - step); break;
        case 'Home': set(min); break;
        case 'End': set(max); break;
        case 'Enter': case ' ': select(tool); break;
        default: return;
      }
      event.preventDefault();
    });
  }
  return { sizes, handles, cancel: () => cancelDrag?.() };
}
