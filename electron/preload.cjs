const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  isDesktop: true,
  load: () => ipcRenderer.invoke("state:load"),
  startupNotice: () => ipcRenderer.invoke("startup:notice"),
  chooseWordbook: () => ipcRenderer.invoke("wordbook:choose-file"),
  save: (state, previous) => ipcRenderer.invoke("state:save", state, previous),
  command: (name, value) => ipcRenderer.invoke("window:command", name, value),
  onState: (callback) => {
    const fn = (_event, state) => callback(state);
    ipcRenderer.on("state:update", fn);
    return () => ipcRenderer.removeListener("state:update", fn);
  },
  onAction: (callback) => {
    const fn = (_event, action) => callback(action);
    ipcRenderer.on("action", fn);
    return () => ipcRenderer.removeListener("action", fn);
  },
});
