'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const CALLS = ['state', 'tree', 'chat', 'reset', 'tune', 'level', 'main', 'asc', 'node', 'clearTree', 'fromLog', 'pob', 'equip', 'unequip', 'open', 'paste', 'scan', 'settings', 'pickLog', 'prices', 'seen', 'hide', 'size', 'quit'];
const EVENTS = ['state', 'tab', 'loot', 'item', 'scan', 'next', 'toast'];
contextBridge.exposeInMainWorld('api', {
  ...Object.fromEntries(CALLS.map((c) => [c, (...a) => ipcRenderer.invoke(c, ...a)])),
  on: (ch, f) => { if (EVENTS.includes(ch)) ipcRenderer.on(ch, (_, d) => f(d)); },
});
