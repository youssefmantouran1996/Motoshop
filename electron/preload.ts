import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  call: (method: string, ...args: unknown[]) => ipcRenderer.invoke('api', method, args),
  onUpdate: (cb: (s: unknown) => void) => { ipcRenderer.on('update', (_e, s) => cb(s)); },
});
