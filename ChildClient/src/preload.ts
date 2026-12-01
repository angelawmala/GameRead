import { contextBridge, ipcRenderer } from 'electron';

// The only surface the renderer gets. No Node, no direct system access.
contextBridge.exposeInMainWorld('agent', {
  detect: (image: string): Promise<boolean> => ipcRenderer.invoke('process:detect', image),
  close: (image: string): Promise<{ ok: boolean; output: string }> => ipcRenderer.invoke('process:close', image),
});
