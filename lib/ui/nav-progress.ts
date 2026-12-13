export const NAV_START = 'ee:nav-start';

/** The bar is for moving to another page: not for #anchors, ?tabs or links out of the site. */
export function isPageChange(url: string, here: { origin: string; pathname: string }) {
  try {
    const next = new URL(url, here.origin);
    return next.origin === here.origin && next.pathname !== here.pathname;
  } catch {
    return false;
  }
}
