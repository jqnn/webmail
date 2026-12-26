/**
 * A full page load instead of a change of route, so that nothing of the
 * previous session stays in memory and the lists arrive with the page.
 */
export const loadPage = (path: "/" | "/login") => {
  if (window.location.pathname !== path) window.location.replace(path);
};
