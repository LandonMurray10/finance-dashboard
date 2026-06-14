require('dotenv').config();
const { app, BrowserWindow } = require('electron');
const path = require('path');

// Start the local Plaid server
require('./server.js');

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 750,
    webPreferences: {
      contextIsolation: true,
    },
  });

  win.loadURL('http://localhost:' + (process.env.PORT || 5000));
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  app.quit();
});
