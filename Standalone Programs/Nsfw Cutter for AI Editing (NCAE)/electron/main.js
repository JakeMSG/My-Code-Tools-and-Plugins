'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const imageio = require('../src/imageio');

const APP_NAME = 'Nsfw Cutter for AI Editing - v1.0';
const OPEN_FILTER = [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp'] }];

let mainWindow = null;
let quitting = false;

function filtersFor(kind, suggested) {
  const ext = path.extname(String(suggested || '')).toLowerCase();
  const png = { name: 'PNG Image', extensions: ['png'] };
  const webp = { name: 'WebP Image', extensions: ['webp'] };
  const jpeg = { name: 'JPEG Image', extensions: ['jpg', 'jpeg'] };
  if (kind === 'cut') return ext === '.webp' ? [webp, png] : [png, webp];
  if (ext === '.webp') return [webp, png, jpeg];
  if (ext === '.jpg' || ext === '.jpeg') return [jpeg, png, webp];
  return [png, webp, jpeg];
}

function normalizeSavePath(filePath, kind) {
  const resolved = path.resolve(String(filePath || ''));
  const ext = path.extname(resolved).toLowerCase();
  if (kind === 'cut' || kind === 'parts') {
    if (ext === '.png' || (ext === '.webp' && kind === 'cut')) return resolved;
    if (!ext) return resolved + '.png';
    throw new Error('Save the cut image as PNG or WebP. JPEG cannot keep a hole.');
  }
  if (ext === '.png' || ext === '.webp' || ext === '.jpg' || ext === '.jpeg') return resolved;
  if (!ext) return resolved + '.png';
  throw new Error('Save as PNG, WebP, or JPEG.');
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

function createMainWindow() {
  const preloadPath = path.join(__dirname, 'preload.js');
  mainWindow = new BrowserWindow({
    title: APP_NAME,
    width: 1480,
    height: 940,
    minWidth: 1100,
    minHeight: 720,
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
  mainWindow.once('ready-to-show', () => {
    if (mainWindow) mainWindow.show();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpc() {
  ipcMain.handle('pick-image', async (_event, options) => {
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: options && options.title ? String(options.title) : 'Choose a picture',
      defaultPath: options && options.defaultPath ? String(options.defaultPath) : undefined,
      properties: ['openFile'],
      filters: OPEN_FILTER
    });
    if (result.canceled) return '';
    const filePath = String((result.filePaths && result.filePaths[0]) || '');
    if (!imageio.isPictureExt(path.extname(filePath))) return '';
    return filePath;
  });

  ipcMain.handle('pick-save', async (_event, options) => {
    const kind = options && options.kind ? String(options.kind) : 'final';
    const suggested = options && options.defaultPath ? String(options.defaultPath) : 'Image.png';
    const result = await dialog.showSaveDialog(mainWindow || undefined, {
      title: options && options.title ? String(options.title) : 'Save picture',
      defaultPath: suggested,
      filters: filtersFor(kind, suggested)
    });
    if (result.canceled || !result.filePath) return '';
    return normalizeSavePath(result.filePath, kind);
  });

  ipcMain.handle('read-image', async (_event, filePath) => {
    const picture = await imageio.readPicture(filePath);
    return {
      path: picture.path,
      name: picture.name,
      ext: picture.ext,
      mime: picture.mime,
      bytes: picture.bytes
    };
  });

  ipcMain.handle('save-images', async (_event, payload) => {
    const data = payload || {};
    const files = Array.isArray(data.files) ? data.files : [];
    if (!files.length) throw new Error('There is nothing to save.');
    const prepared = files.map((file) => ({
      filePath: normalizeSavePath(file.filePath, file.kind || 'final'),
      width: file.width,
      height: file.height,
      rgba: file.rgba
    }));
    if (!data.overwrite) {
      const existing = await collectExisting(prepared.map((file) => file.filePath));
      if (existing.length) return { ok: false, code: 'exists', paths: existing };
    }
    const written = [];
    for (const file of prepared) {
      written.push(await imageio.saveRgba(file.filePath, file.width, file.height, file.rgba));
    }
    return { ok: true, paths: written };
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
  app.setAppUserModelId('NsfwCutterForAiEditing');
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
    await dialog.showMessageBox({
      type: 'error',
      title: APP_NAME,
      message: 'Failed to start application.',
      detail: message
    });
  } catch (_ignored) {
    // ignore
  }
  app.exit(1);
});
