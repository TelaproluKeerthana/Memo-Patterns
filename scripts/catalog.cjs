'use strict';
// Build-time only. Keep metadata, never HTML, descriptions, tags or solutions.
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const sources={
  'lc-simple.json':'https://raw.githubusercontent.com/juyingnan/leetcode_problems/main/simplified_problems.json',
  'cses.html':'https://cses.fi/problemset/',
  'codeforces.json':'https://codeforces.com/api/problemset.problems'
};
function read(name){
  if(process.argv.includes('--local'))return fs.readFileSync(path.join('.qa','catalog-'+name),'utf8');
  return execFileSync('curl.exe',['--silent','--show-error','--fail','--max-time','45',sources[name]],
    {encoding:'utf8',maxBuffer:16*1024*1024,windowsHide:true});
}
const catalog={};
function add(key,title,difficulty=''){
  if(!/^(lc:[a-z0-9-]+|cses:\d+|cf:\d+:[A-Z0-9]+)$/.test(key)||
    typeof title!=='string'||!title.trim()||title.length>300||/[\x00-\x1f]/.test(title)||
    !/^(Easy|Medium|Hard|\d+)?$/.test(difficulty)||Object.hasOwn(catalog,key))
    throw Error('Invalid or duplicate entry '+key);
  catalog[key]=difficulty?[title.trim(),difficulty]:[title.trim()];
}
for(const {slug,title,level} of JSON.parse(read('lc-simple.json')).stat_status_pairs){
  if(![1,2,3].includes(level))throw Error('Unknown LeetCode difficulty.');
  add('lc:'+slug,title,['','Easy','Medium','Hard'][level]);
}
for(const [,number,title] of read('cses.html').matchAll(/href="\/problemset\/task\/(\d+)\/?">([^<]+)<\/a>/g))
  add('cses:'+number,title.replaceAll('&amp;','&').replaceAll('&#39;',"'").replaceAll('&quot;','"'));
for(const {contestId,index,name,rating} of JSON.parse(read('codeforces.json')).result.problems)
  add('cf:'+contestId+':'+index,name,String(rating??''));
const keys=Object.keys(catalog).sort();
for(const [prefix,min] of [['lc:',3000],['cses:',350],['cf:',10000]]){
  const count=keys.filter(key=>key.startsWith(prefix)).length;
  if(count<min)throw Error('Incomplete catalog for '+prefix);
  console.log(prefix,count);
}
const lines=keys.map(k=>'  '+JSON.stringify(k)+': '+JSON.stringify(catalog[k]));
fs.writeFileSync(path.join(__dirname,'../app/catalog.json'),'{\n'+lines.join(',\n')+'\n}\n');
