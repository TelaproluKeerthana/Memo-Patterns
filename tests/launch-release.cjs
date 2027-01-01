'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const assert=require('node:assert/strict');

async function verifyLaunch(){
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'memopatterns-launch-'));
  const file=path.join(profile,'MemoPatterns.sqlite');
  const child=spawn(process.env.MEMOPATTERNS_TEST_EXE,['--user-data-dir='+profile],{
    windowsHide:true,stdio:'inherit'
  });
  await once(child,'spawn');
  const closed=once(child,'close');
  try {
    for(let n=0;n<80&&child.exitCode===null&&!fs.existsSync(file);n++)await delay(250);
    await delay(1500);
    assert.equal(child.exitCode,null,'The installed app exited during startup');
    assert.ok(fs.statSync(file).size>0,'The installed app did not initialize SQLite');
    console.log('Installed application started and created an isolated SQLite library.');
  } finally {
    child.kill();
    await closed;
  }
}
verifyLaunch().catch(err=>{console.error(err);process.exitCode=1;});
