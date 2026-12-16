'use strict';
// Pure URL rules — kept separate from Electron so they can be unit-tested.

/** Our own sites: stay inside the app window. */
const APP_HOSTS = new Set([
  'bitscorporate.com',
  'www.bitscorporate.com',
  'portal.bitscorporate.com',
  'api.bitscorporate.com',
  'localhost',
  '127.0.0.1',
]);

/**
 * Sign-in / connect pages that the web app opens in a POPUP and that report
 * back to it with window.opener.postMessage. They must open as child windows
 * of the app (not the system browser) or the handshake never completes.
 */
const OAUTH_HOSTS = [
  'accounts.google.com',
  'login.microsoftonline.com',
  'login.live.com',
  'www.facebook.com',
  'facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'business.facebook.com',
  'www.instagram.com',
  'api.instagram.com',
  'www.linkedin.com',
];

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function isAppUrl(url) {
  return APP_HOSTS.has(hostOf(url));
}

function isOAuthUrl(url) {
  const h = hostOf(url);
  return OAUTH_HOSTS.some((o) => h === o || h.endsWith(`.${o}`));
}

/**
 * What to do with window.open / target=_blank:
 *  - 'popup'    → child window inside the app (sign-in popups, about:blank
 *                 that the page will redirect to a sign-in page)
 *  - 'external' → the user's default browser (everything else: PDFs,
 *                 WhatsApp, links in messages…)
 */
function openDisposition(url, features) {
  const isPopup = typeof features === 'string' && /(width|height)=/.test(features);
  if (url === 'about:blank' || url === '') return isPopup ? 'popup' : 'external';
  if (isOAuthUrl(url)) return 'popup';
  if (isPopup && isAppUrl(url)) return 'popup';
  return 'external';
}

/** bits://messages?c=123 → https://bitscorporate.com/messages?c=123 (path only). */
function deepLinkToPath(link) {
  if (typeof link !== 'string' || !link.startsWith('bits://')) return null;
  const rest = link.slice('bits://'.length).replace(/^\/+/, '');
  const path = `/${rest}`;
  // Only in-app paths; never a protocol-relative or absolute URL.
  if (path.startsWith('//') || /^\/[a-z]+:/i.test(path)) return null;
  return path;
}

/** Electron's default UA advertises "Electron/x" — Google refuses sign-in for that. */
function cleanUserAgent(ua) {
  return ua
    .replace(/\sElectron\/[\d.]+/i, '')
    .replace(/\s(BITS Corporate|bits-corporate-desktop)\/[\d.]+/i, '');
}

module.exports = { isAppUrl, isOAuthUrl, openDisposition, deepLinkToPath, cleanUserAgent };
