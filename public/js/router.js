/**
 * Router helper - routing is handled in app.js via hash navigation
 * This file exists for service worker cache compatibility
 */
export function getCurrentRoute() {
  return window.location.hash.replace('#/', '') || 'dashboard';
}
