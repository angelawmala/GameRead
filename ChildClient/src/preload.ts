import { contextBridge, ipcRenderer } from 'electron';

// The only surface the renderer gets. No Node, no direct system access.
contextBridge.exposeInMainWorld('agent', {
  detect: (image: string): Promise<boolean> => ipcRenderer.invoke('process:detect', image),
  close: (image: string): Promise<{ ok: boolean; output: string }> => ipcRenderer.invoke('process:close', image),
});

contextBridge.exposeInMainWorld('child', {
  pair: (code: string) => ipcRenderer.invoke('pair:withCode', code),
  status: () => ipcRenderer.invoke('pair:status'),
  summary: (childId: string) => ipcRenderer.invoke('data:summary', childId),
  verifyParentEditBlocked: (childId: string) => ipcRenderer.invoke('verify:parentEditBlocked', childId),
  signOut: () => ipcRenderer.invoke('pair:signOut'),
});
