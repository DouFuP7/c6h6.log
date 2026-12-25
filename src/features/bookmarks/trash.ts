import { currentPageId, localPageHref, navigateNotebook, preparePageChange, readLocalPages, updateLocalPage, type LocalPage } from '@/services/localPages';

async function flyBookmark(label: string, start: DOMRect, bin: HTMLElement, direction: 'normal' | 'reverse') {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !bin.animate) return;
  const target = bin.getBoundingClientRect();
  const dx = target.left + target.width / 2 - start.left - start.width / 2;
  const dy = target.top + target.height / 2 - start.top - start.height / 2;
  const scrap = document.createElement('div');
  scrap.className = 'bookmark-scrap';
  scrap.textContent = label;
  scrap.setAttribute('aria-hidden', 'true');
  Object.assign(scrap.style, {
    left: start.left + 'px', top: start.top + 'px',
    width: start.width + 'px', height: start.height + 'px',
  });
  document.body.append(scrap);
  const returning = direction === 'reverse';
  try {
    bin.querySelector('.bin-lid')!.animate([
      { transform: 'rotate(0)' },
      { transform: 'rotate(-55deg)', offset: .35 },
      { transform: 'rotate(-55deg)', offset: .8 },
      { transform: 'rotate(0)' },
    ], { duration: 540, delay: returning ? 0 : 280, direction });
    await scrap.animate([
      { transform: 'translate(0,0) rotate(0) scale(1)', easing: 'ease-in' },
      { transform: 'translate(12px,-6px) rotate(-12deg) scale(1)', offset: .2, easing: 'ease-out' },
      { transform: `translate(${dx * .32 - 42}px,${dy * .16 - 42}px) rotate(28deg) scale(.8)`, offset: .5, opacity: 1, easing: 'ease-in' },
      { transform: `translate(${dx}px,${dy}px) rotate(190deg) scale(.08)`, opacity: 0 },
    ], { duration: returning ? 620 : 760, direction }).finished;
  } finally {
    scrap.remove();
  }
}

async function turnToNeighbor(index: number, removedId: string) {
  // 纸张横线不动，只翻动墨迹和照片。保留编辑器用于适配屏幕的 scale。
  const content = document.querySelector<HTMLElement>('.diary-sheet')!;
  const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches && Boolean(content.animate);
  const duration = Number.parseFloat(getComputedStyle(content).getPropertyValue('--page-turn-duration'));
  const lastPage = !readLocalPages().length;
  const leave = animate ? content.animate([
    { opacity: 1, translate: '0', rotate: 'y 0deg' }, { opacity: 0, translate: '-.6rem', rotate: 'y -7deg' },
  ], { duration, delay: lastPage ? 460 : 160, easing: 'ease-in', fill: 'forwards' }) : null;
  if (leave) await leave.finished.catch(() => {});
  if (currentPageId() !== removedId) {
    leave?.cancel();
    return;
  }
  const pages = readLocalPages();
  const neighbor = pages[index] ?? pages.at(-1);
  if (!neighbor) return;
  navigateNotebook(localPageHref(neighbor.id), 'replace');
  leave?.cancel();
  if (animate) {
    await content.animate([
      { opacity: 0, translate: '.6rem', rotate: 'y 6deg' },
      { opacity: 1, translate: '0', rotate: 'y 0deg' },
    ], { duration, easing: 'ease-out' }).finished.catch(() => {});
  }
}

export function enableTrash(list: HTMLElement, findLink: (id: string) => HTMLAnchorElement | undefined) {
  const bin = document.querySelector<HTMLButtonElement>('.bookmark-bin')!;
  const dialog = document.querySelector<HTMLDialogElement>('.trash-dialog')!;
  const items = dialog.querySelector<HTMLElement>('.trash-list')!;
  const empty = dialog.querySelector<HTMLButtonElement>('.empty-trash')!;
  const status = dialog.querySelector<HTMLElement>('[role=status]')!;
  const confirm = document.querySelector<HTMLDialogElement>('.discard-dialog')!;
  let pending: readonly LocalPage[] = [];
  let clearing = false;
  const error = document.querySelector<HTMLElement>('.trash-error')!;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'bookmark-delete';
  remove.title = '撕下页签';
  remove.innerHTML = `<svg width="17" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M2 5q7-1 16 0M7 4V2h6v2M4 5l1 12q4 2 10 0l1-12M8 8l.4 6m3.6-6-.4 6"/>
  </svg>`;
  let armed: HTMLAnchorElement | undefined;
  let pressing: (() => void) | undefined;
  let busy: 'restore' | 'remove' | undefined;

  function dismiss() {
    pressing?.();
    remove.remove();
    armed = undefined;
    error.textContent = '';
  }

  function arm(link: HTMLAnchorElement) {
    armed = link;
    remove.setAttribute('aria-label', '撕下页签 ' + link.title);
    link.after(remove);
  }

  async function restorePage(page: LocalPage) {
    if (busy || clearing) return;
    if (!preparePageChange()) {
      status.textContent = '请先完成当前页的书写。';
      return;
    }
    busy = 'restore';
    try {
      updateLocalPage(page.id, item => { delete item.trashed; });
    } catch {
      busy = undefined;
      status.textContent = '未保存，请重试。';
      return;
    }

    // 目录更新会同步插入真实页签。先留出它的位置，等纸片飞回再显示。
    const link = findLink(page.id);
    const site = list.closest<HTMLElement>('.site')!;
    let interrupted = false;
    function interrupt() { interrupted = true; }
    window.addEventListener('popstate', interrupt);
    window.addEventListener('pagehide', interrupt);
    site.inert = true;
    dialog.inert = true;
    try {
      if (link && !matchMedia('(prefers-reduced-motion: reduce)').matches && typeof dialog.animate === 'function') {
        link.style.visibility = 'hidden';
        dialog.classList.add('is-returning');
        await dialog.animate([
          { opacity: 1, transform: 'translateY(0) scale(1)' },
          { opacity: 0, transform: 'translateY(6px) scale(.98)' },
        ], { duration: 140, easing: 'ease-out' }).finished;
        dialog.close();
        if (!interrupted && link.isConnected) {
          const slot = link.parentElement!;
          slot.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
          await flyBookmark(link.title, slot.getBoundingClientRect(), bin, 'reverse');
        }
      }
    } catch {
      // 动画被浏览器取消时，仍按已保存的目录完成放回。
    } finally {
      dialog.close();
      dialog.classList.remove('is-returning');
      if (link) link.style.visibility = '';
      dialog.inert = site.inert = false;
      window.removeEventListener('popstate', interrupt);
      window.removeEventListener('pagehide', interrupt);
      busy = undefined;
    }
    // 复用正常点击的翻页、画圈和历史记录。用户已前进或后退时不抢回页面。
    if (!interrupted && link?.isConnected && !link.hasAttribute('aria-current')) link.click();
  }

  function askDiscard(targets: readonly LocalPage[]) {
    if (!targets.length || clearing) return;
    pending = targets;
    const scope = targets.length === 1 ? '「' + targets[0].title + '」' : '垃圾桶中的 ' + targets.length + ' 页';
    confirm.querySelector('p')!.textContent = '确定丢掉' + scope + '吗？日记内容和其他页未使用的照片将永久删除，无法放回。';
    confirm.returnValue = '';
    confirm.showModal();
  }

  confirm.addEventListener('close', async () => {
    const targets = pending;
    pending = [];
    if (confirm.returnValue !== 'discard' || !targets.length) return;
    clearing = true;
    items.inert = empty.disabled = true;
    status.textContent = '正在清理…';
    try {
      const { discardPages } = await import('../diary/discard');
      await discardPages(new Set(targets.map(page => page.id)));
      status.textContent = '已彻底删除 ' + targets.length + ' 页。';
    } catch {
      status.textContent = '未能完成清理，请检查存储设置后重试。';
    } finally {
      clearing = false;
      items.inert = false;
      refresh();
    }
  });

  function refresh(renderList = dialog.open) {
    dismiss();
    const trashed = readLocalPages(true);
    bin.hidden = !trashed.length && !list.querySelector('[data-local-bookmark]');
    bin.classList.toggle('has-pages', Boolean(trashed.length));
    if (!renderList || busy === 'restore') return;
    empty.hidden = !trashed.length;
    empty.disabled = clearing;
    empty.onclick = () => askDiscard(trashed);

    items.replaceChildren();
    if (!trashed.length) items.textContent = '还没有撕下的页签。';
    for (const page of trashed) {
      const row = document.createElement('div');
      const title = document.createElement('span');
      title.textContent = page.title;
      const restore = document.createElement('button');
      restore.type = 'button';
      restore.textContent = '放回';
      restore.setAttribute('aria-label', '放回 ' + page.title);
      restore.addEventListener('click', () => restorePage(page));
      const discard = document.createElement('button');
      discard.type = 'button';
      discard.textContent = page.purging ? '继续清理' : '丢掉';
      discard.setAttribute('aria-label', discard.textContent + ' ' + page.title);
      discard.addEventListener('click', () => askDiscard([page]));
      restore.hidden = Boolean(page.purging);
      row.append(title, restore, discard);
      items.append(row);
    }
  }

  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    empty.onclick = null;
    items.replaceChildren();
  });
  bin.addEventListener('click', () => {
    if (busy) return;
    if (!clearing) status.textContent = '';
    refresh(true);
    dialog.showModal();
  });

  remove.addEventListener('click', async () => {
    if (!armed || busy) return;
    const id = armed.dataset.localBookmark!;
    const currentId = currentPageId();
    if (id === currentId && !preparePageChange()) {
      error.textContent = '请先完成当前页的书写。';
      return;
    }
    const label = armed.title;
    const rect = armed.getBoundingClientRect();
    const pages = readLocalPages();
    const index = pages.findIndex(page => page.id === id);
    if (index < 0) return;
    const site = list.closest<HTMLElement>('.site')!;
    if (id === currentId) site.inert = true;
    busy = 'remove';
    try {
      updateLocalPage(id, page => { page.trashed = true; });
    } catch {
      site.inert = false;
      busy = undefined;
      error.textContent = '页签未能撕下，请检查本地存储空间。';
      return;
    }
    try {
      await Promise.allSettled([
        flyBookmark(label, rect, bin, 'normal'),
        id === currentId ? turnToNeighbor(index, id) : undefined,
      ]);
    } finally {
      busy = undefined;
      site.inert = false;
      if (id === currentId && currentPageId() === id) {
        const fallback = readLocalPages()[0];
        navigateNotebook(fallback ? localPageHref(fallback.id) : '/', 'replace');
      }
    }
  });

  document.addEventListener('pointerdown', event => {
    if (!remove.contains(event.target as Node)) dismiss();
  }, true);
  window.addEventListener('blur', dismiss);
  window.addEventListener('pagehide', dismiss);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && (armed || pressing)) {
      event.preventDefault();
      armed?.focus();
      dismiss();
    }
  });

  function bind(link: HTMLAnchorElement) {
    let suppressClick = false;
    link.draggable = false;
    link.addEventListener('contextmenu', event => {
      if (armed === link || pressing) event.preventDefault();
    });
    link.addEventListener('click', event => {
      if (armed === link || (suppressClick && event.detail)) event.preventDefault();
    });
    link.addEventListener('keydown', event => {
      if (event.key !== 'Delete') return;
      event.preventDefault();
      arm(link);
      remove.focus();
    });
    link.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || busy) return;
      suppressClick = false;
      link.setPointerCapture(event.pointerId);
      const timer = window.setTimeout(() => {
        suppressClick = true;
        arm(link);
      }, 800);
      function move(e: PointerEvent) {
        if (Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) > 6) {
          suppressClick = true;
          stop();
        }
      }
      function stop() {
        clearTimeout(timer);
        link.removeEventListener('pointermove', move);
        link.removeEventListener('pointerup', stop);
        link.removeEventListener('lostpointercapture', stop);
        link.removeEventListener('pointercancel', stop);
        pressing = undefined;
      }
      pressing = stop;
      link.addEventListener('pointermove', move);
      link.addEventListener('pointerup', stop);
      link.addEventListener('lostpointercapture', stop);
      link.addEventListener('pointercancel', stop);
    });
  }

  return { bind, refresh, dismiss, get restoring() { return busy === 'restore'; } };
}
