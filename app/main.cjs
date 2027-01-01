'use strict';
const {app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, nativeImage, shell} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL}=require('node:url');
const Store = require('./store.cjs');
const {link,localDay}=require('./schedule.cjs');
const {problemDetails}=require('./problem-links.cjs');

// Set the native palette before the first paint, including the Windows title bar.
function applyTheme(theme){
  const dark=theme==='midnight';
  nativeTheme.themeSource=dark?'dark':'light';
  return dark?'#0e1522':theme==='aqua'?'#ededed':'#f5f7fb';
}

function createDesktop({dir=app.getPath('userData'),visible=true,dialogs=dialog}={}) {
  fs.mkdirSync(dir,{recursive:true});
  const database=path.join(dir,'MemoPatterns.sqlite');
  const store=new Store(database);
  const page=path.join(__dirname,'ui','index.html');
  const win=new BrowserWindow({
    width:1190,height:850,minWidth:860,minHeight:640,show:false,
    backgroundColor:applyTheme(store.theme()),title:'MemoPatterns',icon:path.join(__dirname,'icon.png'),
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}
  });
  // macOS routes standard clipboard and editing shortcuts through the application menu.
  Menu.setApplicationMenu(process.platform==='darwin'?Menu.buildFromTemplate([
    {role:'appMenu'},{role:'editMenu'},{role:'windowMenu'}
  ]):null);
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.session.setPermissionRequestHandler((_wc,_permission,cb)=>cb(false));
  win.on('closed',()=>{ipcMain.removeHandler('memo');store.close();});
  let busy=false;
  const filters=[{name:'Excel workbook',extensions:['xlsx']}];
  async function transfer(action) {
    const {buildWorkbook,readWorkbook}=require('./workbook.cjs');
    if(action==='export'){
      const result=await dialogs.showSaveDialog(win,{title:'Export progress',defaultPath:'MemoPatterns-'+localDay()+'.xlsx',filters});
      if(result.canceled)return;
      const file=result.filePath;
      if(!/\.xlsx$/i.test(file))throw Error('Use an .xlsx filename.');
      const data=store.snapshot(true);
      const buffer=await buildWorkbook(data).xlsx.writeBuffer();
      const tmp=file+'.'+Date.now()+'.tmp';
      await fs.promises.writeFile(tmp,buffer,{flag:'wx'});
      try {await fs.promises.rename(tmp,file);} catch(e) {await fs.promises.unlink(tmp).catch(()=>{});throw e;}
      return {message:'Progress exported to '+path.basename(file)};
    }
    const result=await dialogs.showOpenDialog(win,{title:'Restore progress',properties:['openFile'],filters});
    if(result.canceled)return;
    const data=await readWorkbook(result.filePaths[0],localDay());
    const previous=store.snapshot();
    const confirm=await dialogs.showMessageBox(win,{
      type:'warning',title:'Restore progress',buttons:['Cancel','Restore backup'],defaultId:0,cancelId:0,
      message:'Replace your library with the backup from '+data.today+'?',
      detail:'Restore '+data.problems.length+' problems and '+data.reviews.length+' reviews.\nReplace '+previous.problems.length+' problems and '+previous.reviews.length+' reviews.\n\n'+
        'Your '+previous.sketches.length+' saved sketches will be replaced by the sketches in this workbook.\n\n'+
        (data.version>=3?'The saved tag list will replace your current tags.':'This older workbook will rebuild tags from the restored problems. Unused tags will be removed.')+'\n\n'+
        (data.version===1?'This older workbook has no calendar history. Tracking resumes from its export date.\n\n':'')+
        'Your current database will be backed up in the Backups folder beside MemoPatterns.sqlite.'
    });
    if(confirm.response!==1)return;
    store.backupBefore('restore');
    store.replace(data);
    return {message:'Restored '+data.problems.length+' problems and '+data.reviews.length+' reviews.'};
  }
  ipcMain.handle('memo',async(event,key,p={})=>{
    if(event.sender!==win.webContents || event.senderFrame?.url!==pathToFileURL(page).href)throw Error('Unexpected page.');
    try {
      if(busy && key!=='load')throw Error('Finish the current file operation first.');
      switch(key){
        case 'load':return store.snapshot();
        case 'blocks':return store.blocks(p.id,'editor');
        case 'sketch':return store.sketches.get(p.id);
        case 'sketchPreview':{
          const img=nativeImage.createFromBuffer(Buffer.from(store.sketches.get(p.id).png,'base64'));
          const {width,height}=img.getSize();
          const scale=Math.min(1,520/width,320/height);
          return (scale<1?img.resize({width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))}):img).toDataURL();
        }
        case 'saveSketch':return store.sketches.save(p);
        case 'linkSketch':return store.sketches.setProblems(p.id,p.problemIds);
        case 'deleteSketch':return store.sketches.remove(p.id);
        case 'problemDetails':return problemDetails(p.url);
        case 'theme':{
          const theme=store.setTheme(p.theme);
          win.setBackgroundColor(applyTheme(theme));
          return theme;
        }
        case 'visibility':return store.setVisibility(p);
        case 'save':return store.save(p);
        case 'createTag':return store.tags.create(p.kind,p.name);
        case 'renameTag':return store.tags.rename(p.kind,p.previous,p.name);
        case 'deleteTag':return store.tags.remove(p.kind,p.name);
        case 'grade':return store.grade(p.id,p.rating,p.note,p.today);
        case 'previewSchedule':return store.previewSchedule(p.kind,p.span);
        case 'reschedule':return store.reschedule(p);
        case 'undoSchedule':return store.undoSchedule(p.batch);
        case 'undo':return store.undo(p.id);
        case 'archive':return store.archive(p.id,!!p.archived);
        case 'show':return shell.showItemInFolder(database);
        case 'open':{
          const {url}=store.problem(p.id);
          if(!link(url))throw Error('No URL saved.');
          await shell.openExternal(new URL(url).href);
          return;
        }
        case 'restore':case 'export':
          busy=true;try {return await transfer(key);}finally{busy=false;}
        default:throw Error('Unknown action.');
      }
    }catch(e){return {error:e.message};}
  });
  if(visible)win.once('ready-to-show',()=>win.show());
  const ready=win.loadFile(page);
  return {win,ready,store,database};
}
module.exports={createDesktop};

if(require.main===module) {
  app.setName('MemoPatterns');
  if(process.platform==='win32')app.setAppUserModelId('local.memopatterns.desktop');
  if(!app.requestSingleInstanceLock())app.quit();
  else {
    let main;
    app.on('second-instance',()=>{if(main){main.restore();main.show();main.focus();}});
    app.whenReady().then(()=>{
      const desktop=createDesktop();
      main=desktop.win;
      return desktop.ready;
    }).catch(err=>{dialog.showErrorBox('Unable to open MemoPatterns',err.message);app.quit();});
    app.on('window-all-closed',()=>app.quit());
  }
}
