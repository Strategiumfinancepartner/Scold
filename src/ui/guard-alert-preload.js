const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('guardAlert', {
  onShow: callback => ipcRenderer.on('guard-alert:show', (_event, value) => callback(value)),
  answer: value => ipcRenderer.send('guard-alert:answer', value === 'mute' ? 'mute' : 'ok'),
  resize: height => ipcRenderer.send('guard-alert:resize', Number(height))
});
