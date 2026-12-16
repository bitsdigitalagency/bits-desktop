'use strict';
// The only things the website can ask of the desktop shell. Nothing here
// exposes Node, the file system or arbitrary IPC.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bitsDesktop', {
  isDesktop: true,
  platform: process.platform,
  /** Dock / taskbar unread badge (0 clears it). */
  setBadge: (count) => ipcRenderer.send('bits:badge', Number(count) || 0),
  /** Native notification; clicking it opens `link` (an in-app path). */
  notify: (payload) =>
    ipcRenderer.send('bits:notify', {
      title: String(payload?.title ?? ''),
      body: payload?.body == null ? '' : String(payload.body),
      link: typeof payload?.link === 'string' ? payload.link : undefined,
      silent: !!payload?.silent,
    }),
  /** Deep links / menu shortcuts → client-side navigation. Returns an unsubscribe. */
  onNavigate: (cb) => {
    const handler = (_e, p) => {
      if (typeof p === 'string' && p.startsWith('/')) cb(p);
    };
    ipcRenderer.on('bits:navigate', handler);
    return () => ipcRenderer.removeListener('bits:navigate', handler);
  },
  info: () => ipcRenderer.invoke('bits:info'),
  retry: (url) => ipcRenderer.send('bits:retry', url),
});
