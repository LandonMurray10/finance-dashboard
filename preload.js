const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  onOAuthRedirect: (callback) => {
    ipcRenderer.on('oauth-redirect', (event, url) => callback(url));
  },
});
