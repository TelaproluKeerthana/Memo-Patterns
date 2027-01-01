'use strict';
const path=require('node:path');

// Installer checks point at the files extracted by Setup or mounted from the DMG.
const dist=path.resolve('dist',process.argv.includes('--versioned')?require('../package.json').version:'.');
const archive=process.env.MEMOPATTERNS_TEST_ARCHIVE||
  (process.argv.includes('--packaged')?path.join(dist,'MemoPatterns/resources/app.asar'):null);
if(archive)console.log('Testing packaged application at',archive);
module.exports=require(archive?path.resolve(archive,'app/main.cjs'):'../app/main.cjs');
