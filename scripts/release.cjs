'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {Arch,Platform,build}=require('electron-builder');
const {Resvg}=require('@resvg/resvg-js');
const {version}=require('../package.json');

async function release(){
  const mac=process.platform==='darwin';
  if(!mac&&process.platform!=='win32')throw Error('Run the installer build on macOS or Windows.');
  const output=path.join('dist','release',version);
  const icon=path.join(output,'icon.png');
  fs.mkdirSync(output,{recursive:true});
  const logo=new Resvg(fs.readFileSync('app/ui/mark.svg'),{fitTo:{mode:'width',value:1024}});
  fs.writeFileSync(icon,logo.render().asPng());
  await build({
    targets:mac?Platform.MAC.createTarget('dmg',Arch.arm64):Platform.WINDOWS.createTarget('nsis',Arch.x64),
    publish:'never',
    config:{
      appId:'local.memopatterns.desktop',
      publish:null,
      directories:{output},
      files:['app/**/*','package.json'],
      npmRebuild:false,
      icon,
      // Reuse the installed Windows runtime only when it matches the target.
      ...(!mac&&process.arch==='x64'?{electronDist:path.dirname(require('electron'))}:{}),
      win:{signExecutable:false},
      nsis:{
        artifactName:'MemoPatterns-${version}-Windows-x64-Setup.exe',
        oneClick:false,perMachine:false,allowToChangeInstallationDirectory:true,
        deleteAppDataOnUninstall:false
      },
      mac:{
        category:'public.app-category.education',
        identity:'-',hardenedRuntime:false,notarize:false
      },
      dmg:{artifactName:'MemoPatterns-${version}-macOS-arm64.dmg'}
    }
  });
}
release().catch(err=>{console.error(err);process.exitCode=1;});
