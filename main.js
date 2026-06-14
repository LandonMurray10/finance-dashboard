require('dotenv').config();
const { app, BrowserWindow } = require('electron');
const path = require('path');

// Start the local Plaid server
require('./server.js');

const OAUTH_REDIRECT_BASE = 'https://landonmurray10.github.io/finance-dashboard/oauth.html';
let mainWindow = null;

function sendOAuthRedirect(url) {
  if (mainWindow && url) {
    mainWindow.webContents.send('oauth-redirect', url);
  }
}

function handleNavigation(event, url) {
  if (url.startsWith(OAUTH_REDIRECT_BASE)) {
    event.preventDefault();
    sendOAuthRedirect(url);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 750,
    webPreferences: {
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  mainWindow.loadURL('http://localhost:' + (process.env.PORT || 5000));

  // Plaid Link runs inside the same window; intercept the OAuth redirect
  // before it actually navigates away from the app.
  mainWindow.webContents.on('will-navigate', handleNavigation);
  mainWindow.webContents.on('will-redirect', handleNavigation);
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  app.quit();
});
