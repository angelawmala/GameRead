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
  setProfile: (childId: string, avatarKey: string | null, nickname: string | null) => ipcRenderer.invoke('profile:set', childId, avatarKey, nickname),
  verifyParentPin: (childId: string, pin: string) => ipcRenderer.invoke('pin:verifyParent', childId, pin),
  assignedBooks: (childId: string) => ipcRenderer.invoke('books:assigned', childId),
  bookContent: (bookId: string) => ipcRenderer.invoke('books:content', bookId),

  // Reward loop: reading session + play redemption.
  startReading: (childId: string, bookId: string) => ipcRenderer.invoke('read:start', childId, bookId),
  readProgress: (pagesRead: number, currentPage: number, charOffset: number) => ipcRenderer.invoke('read:progress', pagesRead, currentPage, charOffset),
  endReading: () => ipcRenderer.invoke('read:end'),
  getWallet: (childId: string) => ipcRenderer.invoke('wallet:get', childId),
  startPlay: (childId: string, minutes: number) => ipcRenderer.invoke('play:start', childId, minutes),
  endPlay: (childId: string) => ipcRenderer.invoke('play:end', childId),
  onWalletRefresh: (cb: () => void) => ipcRenderer.on('wallet:refresh', () => cb()),
  verifyParentEditBlocked: (childId: string) => ipcRenderer.invoke('verify:parentEditBlocked', childId),
  signOut: () => ipcRenderer.invoke('pair:signOut'),

  // Time-driven exit (default). The clock runs in the main process.
  startTimer: (childId: string) => ipcRenderer.invoke('timer:start', childId),
  continueReading: () => ipcRenderer.invoke('timer:continue'),
  leave: () => ipcRenderer.invoke('timer:leave'),
  setReadingActive: (active: boolean) => ipcRenderer.invoke('reading:setActive', active),
  onTick: (cb: (d: { remaining: number; extra: number; phase: string }) => void) =>
    ipcRenderer.on('timer:tick', (_e, d) => cb(d)),
  onTimeUp: (cb: (d: { extra: number }) => void) =>
    ipcRenderer.on('timer:timeUp', (_e, d) => cb(d)),

  // Emergency exit (parent PIN, verified server-side). Lives in its own window.
  emergencyExit: (childId: string, pin: string) => ipcRenderer.invoke('exit:emergency', childId, pin),
  emergencyCancel: () => ipcRenderer.invoke('emergency:cancel'),

  // Custom frameless-window chrome.
  requestExit: () => ipcRenderer.invoke('app:requestExit'),
  toggleFullscreen: (): Promise<{ fullscreen: boolean }> => ipcRenderer.invoke('window:toggleFullscreen'),

  // Per-child reader display preferences.
  getPrefs: (childId: string) => ipcRenderer.invoke('prefs:get', childId),
  savePrefs: (childId: string, prefs: unknown) => ipcRenderer.invoke('prefs:save', childId, prefs),

  // Bookmarks (per child + book).
  listBookmarks: (childId: string, bookId: string) => ipcRenderer.invoke('bookmarks:list', childId, bookId),
  addBookmark: (childId: string, bookId: string, offset: number) => ipcRenderer.invoke('bookmarks:add', childId, bookId, offset),
  removeBookmark: (childId: string, bookId: string, offset: number) => ipcRenderer.invoke('bookmarks:remove', childId, bookId, offset),
});
