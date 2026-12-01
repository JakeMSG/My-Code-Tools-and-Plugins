'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('dlim', {
  isElectron: true,
  getPathForFile(file) {
    try {
      return webUtils.getPathForFile(file);
    } catch (_error) {
      return file && file.path ? String(file.path) : '';
    }
  },
  pickImages: (options) => ipcRenderer.invoke('pick-images', options),
  pickSaveImage: (options) => ipcRenderer.invoke('pick-save-image', options),
  pickSaveSetup: (options) => ipcRenderer.invoke('pick-save-setup', options),
  pickOpenSetup: (options) => ipcRenderer.invoke('pick-open-setup', options),
  readImage: (filePath) => ipcRenderer.invoke('read-image', filePath),
  readSetup: (filePath) => ipcRenderer.invoke('read-setup', filePath),
  saveImage: (payload) => ipcRenderer.invoke('save-image', payload),
  saveSetup: (payload) => ipcRenderer.invoke('save-setup', payload),
  confirm: (options) => ipcRenderer.invoke('confirm', options),
  showItemInFolder: (filePath) => ipcRenderer.invoke('show-item-in-folder', filePath)
});
