import { navigateNotebook, onPagesChanged, preparePageChange, localPageIndex, refreshLocalPage } from '@/services/localPages';

export function enablePageNavigation(content: HTMLElement) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let request = 0;
  let position = history.state?.diaryPosition ?? 0;
  let current = location.href;
  // 撕下当前页会替换历史条目，位置不变，但地址已换成邻页。
  onPagesChanged(() => {
    if ((history.state?.diaryPosition ?? 0) === position) current = location.href;
  });

  function turn(href: string, mode: 'push' | 'pop') {
    const ticket = ++request;
    const targetPosition = history.state?.diaryPosition ?? 0;
    if (href === current) {
      position = targetPosition;
      return;
    }
    if (!preparePageChange()) {
      // popstate 触发时地址已变化。退回原历史条目，保留未落笔的草稿。
      if (mode === 'pop' && position !== targetPosition) history.go(position - targetPosition);
      return;
    }

    function change() {
      // 连点页签或翻页中途前进、后退时，只执行最后一次切换。
      if (ticket !== request) return;
      if (mode === 'pop') refreshLocalPage();
      else {
        const previousView = document.body.dataset.view;
        navigateNotebook(href, 'push');
        if (document.body.dataset.view !== previousView) window.scrollTo(0, 0);
      }
      current = location.href;
      position = history.state?.diaryPosition ?? 0;
    }

    if (reducedMotion.matches) {
      change();
    } else if (document.startViewTransition) {
      // 复用跨文档翻页的 notebook-page 与 notebook-bookmarks 样式。
      const transition = document.startViewTransition(change);
      transition.ready.catch(() => {}); // 新一次翻页可打断旧动画。
    } else {
      change();
      content.classList.add('is-turning');
      for (const animation of content.getAnimations()) {
        if (animation instanceof CSSAnimation && animation.animationName === 'page-in') animation.currentTime = 0;
      }
    }
  }

  content.addEventListener('animationend', event => {
    if (event.target === content) content.classList.remove('is-turning');
  });

  document.querySelector<HTMLElement>('[data-bookmark-list]')!.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a');
    const id = link?.dataset.localBookmark;
    if (!link || link.target || link.hasAttribute('download') || link.hasAttribute('aria-current')) return;
    event.preventDefault();
    if (id && localPageIndex(id, true) < 0) return;
    turn(link.href, 'push');
  });

  window.addEventListener('pagehide', () => { request++; });
  window.addEventListener('popstate', () => turn(location.href, 'pop'));
}
