'use strict';
const test = require('node:test');
const assert = require('node:assert');
const r = require('../src/routing');

test('sign-in popups stay in the app, everything else opens in the browser', () => {
  assert.equal(r.openDisposition('https://accounts.google.com/o/oauth2/v2/auth?x', 'width=520,height=640'), 'popup');
  assert.equal(r.openDisposition('about:blank', 'width=600,height=760'), 'popup');
  assert.equal(r.openDisposition('https://www.facebook.com/v21.0/dialog/oauth', ''), 'popup');
  assert.equal(r.openDisposition('https://api.bitscorporate.com/uploads/x.pdf', ''), 'external');
  assert.equal(r.openDisposition('https://wa.me/9611234', ''), 'external');
  assert.equal(r.openDisposition('https://example.com', 'width=1,height=1'), 'external');
});

test('deep links map to in-app paths only', () => {
  assert.equal(r.deepLinkToPath('bits://messages?c=1'), '/messages?c=1');
  assert.equal(r.deepLinkToPath('bits:///dashboard'), '/dashboard');
  // extra slashes are stripped, so this stays an in-app path, never another site
  assert.equal(r.deepLinkToPath('bits:////evil.com'), '/evil.com');
  assert.equal(r.deepLinkToPath('https://x'), null);
});

test('user agent drops the Electron marker', () => {
  const ua = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) bits-corporate-desktop/1.0.0 Chrome/140.0 Electron/45.8.0 Safari/537.36';
  const out = r.cleanUserAgent(ua);
  assert.ok(!/Electron/.test(out));
  assert.ok(!/bits-corporate-desktop/.test(out));
  assert.ok(/Chrome\/140/.test(out));
});
