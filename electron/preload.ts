import { contextBridge, ipcRenderer, webUtils } from 'electron'

const heardOn =
  <T>(channel: string) =>
  (listen: (said: T) => void) => {
    const hear = (_event: unknown, said: T) => listen(said)
    ipcRenderer.on(channel, hear)
    return () => {
      ipcRenderer.removeListener(channel, hear)
    }
  }

contextBridge.exposeInMainWorld('skydock', {
  pathOf: (file: File) => webUtils.getPathForFile(file) || null,
  frame: {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:state'),
    onMaximized: heardOn<boolean>('window:maximized')
  },
  chooseWorkFolder: () => ipcRenderer.invoke('work-folder:choose'),
  welcome: {
    suggested: () => ipcRenderer.invoke('welcome:suggested'),
    choose: () => ipcRenderer.invoke('welcome:choose'),
    open: (folder: string) => ipcRenderer.invoke('welcome:open', folder)
  },
  zoom: {
    get: () => ipcRenderer.invoke('zoom:get'),
    set: (factor: number) => ipcRenderer.invoke('zoom:set', factor),
    onChange: heardOn<number>('zoom:changed')
  }
})
