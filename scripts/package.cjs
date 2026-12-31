'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const asar=require('@electron/asar');
const render=require('./assets.cjs');
const pkg=require('../package.json');
const lock=require('../package-lock.json');

async function packageDesktop(){
  if(process.platform!=='win32'||process.arch!=='x64')throw Error('Build this package on Windows x64.');
  const electron=path.dirname(require('electron'));
  const target=path.resolve('dist',process.argv.includes('--versioned')?pkg.version:'.','MemoPatterns');
  const work=path.resolve('.qa');
  fs.mkdirSync(work,{recursive:true});
  const stage=fs.mkdtempSync(path.join(work,'package-'));
  fs.cpSync('app',path.join(stage,'app'),{recursive:true});
  fs.copyFileSync('package.json',path.join(stage,'package.json'));
  for(const [key,dep] of Object.entries(lock.packages)){
    if(!key || dep.dev || key.indexOf('/node_modules/')!==-1)continue;
    fs.cpSync(key,path.join(stage,key),{recursive:true});
  }
  fs.mkdirSync(path.join(target,'resources'),{recursive:true});
  await asar.createPackage(stage,path.join(target,'resources','app.asar'));
  for(const name of fs.readdirSync(electron)) {
    if(name!=='electron.exe'&&name!=='resources')
      fs.cpSync(path.join(electron,name),path.join(target,name),{recursive:true});
  }
  const {NtExecutable,NtExecutableResource,Resource,Data}=await import('resedit');
  const exe=NtExecutable.from(fs.readFileSync(path.join(electron,'electron.exe')),{ignoreCert:true});
  const resources=NtExecutableResource.from(exe);
  const group=Resource.IconGroupEntry.fromEntries(resources.entries)[0];
  const icons=[16,24,32,48,64,128,256].map(n=>Data.RawIconItem.from(render(n),n,n,32));
  Resource.IconGroupEntry.replaceIconsForResource(resources.entries,group.id,group.lang,icons);
  for(const version of Resource.VersionInfo.fromEntries(resources.entries)){
    version.setFileVersion(pkg.version+'.0');
    version.setProductVersion(pkg.version+'.0');
    for(const lang of version.getAllLanguagesForStringValues())
      version.setStringValues(lang,{ProductName:'MemoPatterns',FileDescription:'MemoPatterns',InternalName:'MemoPatterns',OriginalFilename:'MemoPatterns.exe',CompanyName:'MemoPatterns'});
    version.outputToResourceEntries(resources.entries);
  }
  resources.outputResource(exe);
  const filename=path.join(target,'MemoPatterns.exe');
  fs.writeFileSync(filename,Buffer.from(exe.generate()));
  console.log('Built '+filename);
  const zip=path.resolve('dist','MemoPatterns-Windows-x64.zip');
  execFileSync('tar.exe',['-a','-cf',path.relative(path.dirname(target),zip),'MemoPatterns'],{cwd:path.dirname(target)});
  console.log('Packaged Windows x64 archive.');
}
packageDesktop().catch(err=>{console.error(err);process.exitCode=1;});
