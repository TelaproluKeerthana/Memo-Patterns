const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('memo', {
  isMac:process.platform==='darwin',
  call:(key,p)=>ipcRenderer.invoke('memo',key,p)
});
