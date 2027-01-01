const BOXES = '#menu-search-input, #animal-search-input';

/**
 * Keeps a menu in sight while the phone's keyboard is up. The keyboard covers the bottom of the page, which is
 * where the menus are, so the page's bottom edge is moved to the top of the keyboard until typing is over.
 */
export function followKeyboard(root: HTMLElement): void {
  const view = window.visualViewport;
  const place = () => {
    if (!view || !root.classList.contains('zt-typing')) return;
    const hidden = root.getBoundingClientRect().bottom - (view.offsetTop + view.height);
    root.style.paddingBottom = hidden > 1 ? `${Math.round(hidden)}px` : '';
  };
  view?.addEventListener('resize', place);
  view?.addEventListener('scroll', place);

  let fingerDown = false;
  window.addEventListener('pointerdown', () => (fingerDown = true), true);
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => (fingerDown = false), true);

  root.addEventListener('focusin', (e) => {
    if (!(e.target as Element).matches(BOXES)) return;
    root.classList.add('zt-typing');
    place();
  });
  // Tapping a result ends the typing. The menu only moves once that tap has landed, or it would miss.
  const settle = () => {
    if (document.activeElement?.matches(BOXES)) return;
    if (fingerDown) {
      window.setTimeout(settle, 80);
      return;
    }
    root.classList.remove('zt-typing');
    root.style.paddingBottom = '';
    window.scrollTo(0, 0);
  };
  root.addEventListener('focusout', (e) => {
    if ((e.target as Element).matches(BOXES)) window.setTimeout(settle, 80);
  });
}
