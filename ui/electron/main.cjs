const { app, BrowserWindow, Tray, Menu, shell, nativeTheme } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');

let mainWindow;
let tray = null;
let coreProcess = null;

const isDev = process.env.NODE_ENV === 'development';

// The path to the PyInstaller bundled executable
const coreExecutableName = process.platform === 'win32' ? 'kontext-core.exe' : 'kontext-core';
const coreExecutablePath = isDev 
  ? path.join(__dirname, '../../core/dist', coreExecutableName)
  : path.join(process.resourcesPath, 'core', coreExecutableName);

function startCoreBackend() {
  if (fs.existsSync(coreExecutablePath)) {
    console.log(`Starting Kontext Core from: ${coreExecutablePath}`);
    coreProcess = spawn(coreExecutablePath, [], {
      stdio: 'pipe',
      windowsHide: true
    });

    coreProcess.stdout.on('data', (data) => {
      console.log(`Core: ${data}`);
    });

    coreProcess.stderr.on('data', (data) => {
      console.error(`Core Error: ${data}`);
    });

    coreProcess.on('close', (code) => {
      console.log(`Core exited with code ${code}`);
    });
  } else {
    console.error(`Kontext Core executable not found at: ${coreExecutablePath}`);
    if (isDev) {
      console.log('Running in dev mode, starting backend via python...');
      coreProcess = spawn('python', ['-m', 'uvicorn', 'main:app', '--reload'], {
        cwd: path.join(__dirname, '../../core'),
        stdio: 'pipe',
        windowsHide: true
      });

      coreProcess.stdout.on('data', (data) => {
        console.log(`Core (Dev): ${data}`);
      });

      coreProcess.stderr.on('data', (data) => {
        console.error(`Core Error (Dev): ${data}`);
      });

      coreProcess.on('close', (code) => {
        console.log(`Core (Dev) exited with code ${code}`);
      });
    }
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false, // Don't show until ready or requested
    icon: path.join(__dirname, '../public/Kontext.png'),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Prevent closing when clicking X, minimize to tray instead
  mainWindow.on('close', (event) => {
    if (!app.isQuiting) {
      event.preventDefault();
      mainWindow.hide();
    }
    return false;
  });
}

function getIconPath() {
  const isDark = nativeTheme.shouldUseDarkColors;
  return path.join(__dirname, isDark ? '../public/Kontext-light.png' : '../public/Kontext.png');
}

function createTray() {
  try {
    tray = new Tray(getIconPath());
  } catch (e) {
    console.warn("Failed to load PNG tray icon, using empty/native tray icon if possible", e);
  }

  if (tray) {
    const contextMenu = Menu.buildFromTemplate([
      { label: 'Open Dashboard', click: () => mainWindow.show() },
      { type: 'separator' },
      { label: 'Quit Kontext', click: () => {
          app.isQuiting = true;
          app.quit();
        }
      }
    ]);
    
    tray.setToolTip('Kontext Memory Engine');
    tray.setContextMenu(contextMenu);
    
    tray.on('double-click', () => {
      mainWindow.show();
    });
  }

  nativeTheme.on('updated', () => {
    if (tray) {
      tray.setImage(getIconPath());
    }
  });
}

// Ensure single instance lock
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    // Someone tried to run a second instance, we should focus our window.
    if (mainWindow) {
      if (!mainWindow.isVisible()) mainWindow.show();
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    // Set to open at login
    app.setLoginItemSettings({
      openAtLogin: true,
      path: process.execPath,
      args: ['--hidden']
    });

    Menu.setApplicationMenu(null);

    startCoreBackend();
    createWindow();
    createTray();
    
    // Auto-launch handling:
    // If we were launched with a specific flag from mcp_server.py (e.g., --hidden), 
    // we just stay in tray. Otherwise we might show the window on standard launch.
    if (!process.argv.includes('--hidden')) {
      mainWindow.show();
    }
  });
}

app.on('will-quit', () => {
  if (coreProcess) {
    console.log('Killing Core Process...');
    coreProcess.kill();
  }
});
