'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const pngio = require('../src/pngio');
const webp = require('../src/webp');

const APP_NAME = 'Doll-like Image Manipulator - v1.0';
const OPEN_FILTER = [{ name: 'PNG and WebP', extensions: ['png', 'webp'] }];
const SAVE_FILTERS = [
  { name: 'PNG Image', extensions: ['png'] },
  { name: 'WebP Image', extensions: ['webp'] }
];
const SETUP_FILTER = [{ name: 'Doll setup', extensions: ['dlim'] }];
const MAX_PIXELS = 120000000;

let mainWindow = null;
let quitting = false;

function assertImagePath(filePath) {
  const resolved = path.resolve(String(filePath || ''));
  const ext = path.extname(resolved).toLowerCase();
  if (!resolved || (ext !== '.png' && ext !== '.webp')) {
    throw new Error('Only .png and .webp files are supported.');
  }
  return resolved;
}

function isImagePath(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return ext === '.png' || ext === '.webp';
}

function createMainWindow() {
  const preloadPath = path.join(__dirname, 'preload.js');

  mainWindow = new BrowserWindow({
    title: APP_NAME,
    width: 1500,
    height: 960,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: '#0d1117',
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.removeMenu();
  mainWindow.loadFile(path.join(__dirname, '..', 'public', 'index.html'));
  mainWindow.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && process.env.DLIM_SELFTEST !== '1') {
      mainWindow.show();
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (process.env.DLIM_SELFTEST !== '1' || !mainWindow) return;
    const extra = process.env.DLIM_UI_SCRIPT && fs.existsSync(process.env.DLIM_UI_SCRIPT)
      ? fs.readFileSync(process.env.DLIM_UI_SCRIPT, 'utf8')
      : '';
    const source = '(async function () {\n'
      + 'if (window.dlimReady !== true) throw new Error((window.dlimErrors || ["not ready"]).join("\\n"));\n'
      + extra + '\n'
      + '})()';
    setTimeout(() => {
      if (!mainWindow) return;
      mainWindow.webContents.executeJavaScript(source, true)
        .then(() => {
          console.log('DLIM_READY');
          app.exit(0);
        })
        .catch((err) => {
          console.error(err && err.stack ? err.stack : err);
          app.exit(1);
        });
    }, 300);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function collectExisting(filePaths) {
  const existing = [];
  for (const filePath of filePaths) {
    try {
      await fs.promises.access(filePath);
      existing.push(filePath);
    } catch (_ignored) {
      // missing
    }
  }
  return existing;
}

async function existingImage(candidate) {
  const resolved = path.resolve(String(candidate || ''));
  if (!isImagePath(resolved)) return '';
  try {
    const stat = await fs.promises.stat(resolved);
    if (!stat.isFile()) return '';
    return resolved;
  } catch (_ignored) {
    return '';
  }
}

async function resolveSavedImage(setupDir, filePath) {
  const raw = String(filePath || '').trim();
  if (!raw) return { path: '', missing: '' };
  const direct = await existingImage(raw);
  if (direct) return { path: direct, missing: '' };
  const beside = await existingImage(path.join(setupDir, path.basename(raw)));
  if (beside) return { path: beside, missing: '' };
  return { path: '', missing: raw };
}

function assertPictureSize(width, height, rgba) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1 || w > 32000 || h > 32000) {
    throw new Error('That picture size cannot be saved.');
  }
  if (w * h > MAX_PIXELS) {
    throw new Error('The saved picture would be too large. The limit is 120 million pixels.');
  }
  const bytes = pngio.toBuffer(rgba);
  if (bytes.length < w * h * 4) {
    throw new Error('Picture pixels were not received.');
  }
  return { width: w, height: h, rgba: bytes };
}

function registerIpc() {
  ipcMain.handle('pick-images', async (_event, options) => {
    const multi = !options || options.multi !== false;
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: options && options.title ? String(options.title) : 'Select pictures',
      properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: OPEN_FILTER
    });
    if (result.canceled) return [];
    return (result.filePaths || []).filter(isImagePath);
  });

  ipcMain.handle('pick-save-image', async (_event, options) => {
    const suggested = options && options.defaultPath ? String(options.defaultPath) : 'Doll.png';
    const result = await dialog.showSaveDialog(mainWindow || undefined, {
      title: options && options.title ? String(options.title) : 'Create picture',
      defaultPath: suggested,
      filters: SAVE_FILTERS
    });
    if (result.canceled) return '';
    let filePath = String(result.filePath || '').trim();
    if (filePath && !isImagePath(filePath)) {
      const fallback = path.extname(suggested).toLowerCase() === '.webp' ? '.webp' : '.png';
      filePath += fallback;
    }
    return filePath;
  });

  ipcMain.handle('pick-save-setup', async (_event, options) => {
    const suggested = options && options.defaultPath ? String(options.defaultPath) : 'Doll.dlim';
    const result = await dialog.showSaveDialog(mainWindow || undefined, {
      title: options && options.title ? String(options.title) : 'Save Doll setup',
      defaultPath: suggested,
      filters: SETUP_FILTER
    });
    if (result.canceled) return '';
    let filePath = String(result.filePath || '').trim();
    if (filePath && path.extname(filePath).toLowerCase() !== '.dlim') filePath += '.dlim';
    return filePath;
  });

  ipcMain.handle('pick-open-setup', async () => {
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Load Doll setup',
      properties: ['openFile'],
      filters: SETUP_FILTER
    });
    if (result.canceled) return '';
    return String((result.filePaths && result.filePaths[0]) || '').trim();
  });

  ipcMain.handle('read-image', async (_event, filePath) => {
    const resolved = assertImagePath(filePath);
    const buffer = await fs.promises.readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    const size = ext === '.webp' ? webp.readWebpSize(buffer) : await pngio.parsePngBuffer(buffer);
    return {
      path: resolved,
      name: path.basename(resolved),
      width: size.width,
      height: size.height,
      mime: ext === '.webp' ? 'image/webp' : 'image/png',
      bytes: buffer
    };
  });

  ipcMain.handle('read-setup', async (_event, filePath) => {
    const resolved = path.resolve(String(filePath || ''));
    if (path.extname(resolved).toLowerCase() !== '.dlim') {
      throw new Error('Choose a .dlim setup file.');
    }
    const stat = await fs.promises.stat(resolved);
    if (!stat.isFile()) throw new Error('That setup path is not a file.');
    if (stat.size > 5 * 1024 * 1024) throw new Error('That setup file is too large.');
    const text = await fs.promises.readFile(resolved, 'utf8');
    let data;
    try {
      data = JSON.parse(text);
    } catch (_err) {
      throw new Error('That setup file is not valid text.');
    }
    const setupDir = path.dirname(resolved);
    const basePath = data && data.base ? data.base.path : '';
    const base = await resolveSavedImage(setupDir, basePath);
    const parts = [];
    const list = data && Array.isArray(data.parts) ? data.parts : [];
    for (const part of list) {
      const found = await resolveSavedImage(setupDir, part && part.path);
      parts.push({
        id: part && part.id ? String(part.id) : '',
        path: found.path,
        missing: found.missing
      });
    }
    return { filePath: resolved, data, resolved: { base, parts } };
  });

  ipcMain.handle('save-image', async (_event, payload) => {
    const data = payload || {};
    const filePath = String(data.filePath || '');
    if (!filePath) throw new Error('No save path was chosen.');
    if (!data.overwrite) {
      const existing = await collectExisting([filePath]);
      if (existing.length) return { ok: false, code: 'exists', paths: existing };
    }
    const picture = assertPictureSize(data.width, data.height, data.rgba);
    const saved = await pngio.saveRgbaImage(filePath, picture.width, picture.height, picture.rgba);
    return { ok: true, paths: [saved] };
  });

  ipcMain.handle('save-setup', async (_event, payload) => {
    const data = payload || {};
    const filePath = path.resolve(String(data.filePath || ''));
    if (!filePath) throw new Error('No save path was chosen.');
    if (path.extname(filePath).toLowerCase() !== '.dlim') {
      throw new Error('Setup files use the .dlim extension.');
    }
    const setup = data.setup;
    if (!setup || setup.format !== 'dlim-setup' || !setup.base || !setup.base.path) {
      throw new Error('Could not build the setup file.');
    }
    if (!data.overwrite) {
      const existing = await collectExisting([filePath]);
      if (existing.length) return { ok: false, code: 'exists', paths: existing };
    }
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
    await fs.promises.writeFile(filePath, JSON.stringify(setup, null, 2) + '\n', 'utf8');
    return { ok: true, paths: [filePath] };
  });

  ipcMain.handle('confirm', async (_event, options) => {
    const result = await dialog.showMessageBox(mainWindow || undefined, {
      type: (options && options.type) || 'question',
      title: (options && options.title) || APP_NAME,
      message: (options && options.message) || '',
      detail: (options && options.detail) || '',
      buttons: (options && options.buttons) || ['Cancel', 'OK'],
      defaultId: options && Number.isInteger(options.defaultId) ? options.defaultId : 1,
      cancelId: options && Number.isInteger(options.cancelId) ? options.cancelId : 0,
      noLink: true
    });
    return result.response;
  });

  ipcMain.handle('show-item-in-folder', async (_event, filePath) => {
    shell.showItemInFolder(path.resolve(String(filePath || '')));
    return true;
  });
}

async function bootstrap() {
  app.setAppUserModelId('DollLikeImageManipulator');
  registerIpc();
  await app.whenReady();
  createMainWindow();

  app.on('activate', () => {
    if (!mainWindow) createMainWindow();
  });

  app.on('window-all-closed', () => {
    if (quitting) return;
    quitting = true;
    app.quit();
  });
}

bootstrap().catch(async (err) => {
  const message = err && err.message ? err.message : String(err);
  try {
    if (process.env.DLIM_SELFTEST === '1') {
      console.error(message);
    } else {
      await dialog.showMessageBox({
        type: 'error',
        title: APP_NAME,
        message: 'Failed to start application.',
        detail: message
      });
    }
  } catch (_ignored) {
    // ignore
  }
  app.exit(1);
});
