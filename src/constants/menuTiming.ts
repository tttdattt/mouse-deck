/**
 * Shared hover open/close delay timings modeled after Windows MenuShowDelay.
 * Adjust these values in one place to tune hover responsiveness across all menus.
 */
export const MENU_SHOW_DELAY_MS = 400;
export const MENU_HIDE_DELAY_MS = 120;

/**
 * Custom window event dispatched whenever a header hover menu actually opens,
 * allowing sibling header menus (e.g. WebSiteHeader / Header / ConnectionGate /
 * AccountMenuButton) to close immediately only once the newly hovered menu opens.
 */
export const HEADER_HOVER_MENU_OPEN_EVENT = 'md-header-hover-menu-open';

export function notifyHeaderHoverMenuOpened(sourceId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ sourceId: string }>(HEADER_HOVER_MENU_OPEN_EVENT, {
      detail: { sourceId },
    })
  );
}
