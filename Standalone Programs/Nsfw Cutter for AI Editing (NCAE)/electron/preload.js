'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('ncae', {
  isElectron: true,
  getPathForFile(file) {
    try {
      return webUtils.getPathForFile(file);
    } catch (_error) {
      return file && file.path ? String(file.path) : '';
    }
  },
  pickImage: (options) => ipcRenderer.invoke('pick-image', options),
  pickSave: (options) => ipcRenderer.invoke('pick-save', options),
  readImage: (filePath) => ipcRenderer.invoke('read-image', filePath),
  saveImages: (payload) => ipcRenderer.invoke('save-images', payload),
  confirm: (options) => ipcRenderer.invoke('confirm', options),
  showItemInFolder: (filePath) => ipcRenderer.invoke('show-item-in-folder', filePath)
});
