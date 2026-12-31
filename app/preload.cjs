const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('memo', {
  call:(key,p)=>ipcRenderer.invoke('memo',key,p)
});
