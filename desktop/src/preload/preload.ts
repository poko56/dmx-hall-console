import { contextBridge, ipcRenderer } from 'electron';
import type { Api } from '../core/api';

const on = (ch: string) => (cb: (v: never) => void) => { ipcRenderer.removeAllListeners(ch); ipcRenderer.on(ch, (_e, v) => cb(v as never)); };

const api: Api = {
  init: () => ipcRenderer.invoke('init'),
  send: c => ipcRenderer.send('cmd', c),
  listPorts: () => ipcRenderer.invoke('ports'),
  connect: (path, board) => ipcRenderer.invoke('connect', path, board),
  disconnect: () => ipcRenderer.invoke('disconnect'),
  openShow: () => ipcRenderer.invoke('openShow'),
  saveShowAs: () => ipcRenderer.invoke('saveShowAs'),
  newShow: () => ipcRenderer.invoke('newShow'),
  onFrame: on('frame'),
  onShow: on('show'),
  onStatus: on('status'),
  onMenu: on('menu'),
};

contextBridge.exposeInMainWorld('api', api);
