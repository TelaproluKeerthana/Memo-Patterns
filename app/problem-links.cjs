'use strict';

const platforms=new Map(Object.entries({
  'leetcode.com':'LeetCode','leetcode.cn':'LeetCode','cses.fi':'CSES',
  'codeforces.com':'Codeforces','atcoder.jp':'AtCoder','hackerrank.com':'HackerRank',
  'geeksforgeeks.org':'GeeksforGeeks','practice.geeksforgeeks.org':'GeeksforGeeks',
  'codechef.com':'CodeChef','interviewbit.com':'InterviewBit','spoj.com':'SPOJ',
  'codingninjas.com':'Coding Ninjas','naukri.com':'Code360','kattis.com':'Kattis','open.kattis.com':'Kattis'
}));

function parseLink(value){
  if(typeof value!=='string'||value.length>32000)return null;
  const url=URL.parse(value);
  if(!url||!['http:','https:'].includes(url.protocol)||url.username||url.password)return null;
  const host=url.hostname.replace(/^www\./,'');
  const path=url.pathname;
  let key='',match;
  if((host==='leetcode.com'||host==='leetcode.cn') &&
    (match=path.match(/^\/(?:contest\/[^/]+\/)?problems\/([a-z0-9-]+)(?:\/|$)/i)))
    key='lc:'+match[1].toLowerCase();
  if(host==='cses.fi'&&(match=path.match(/^\/problemset\/task\/(\d+)(?:\/|$)/)))
    key='cses:'+match[1];
  if(host==='codeforces.com'&&(match=path.match(/^\/(?:problemset\/problem\/(\d+)\/|contest\/(\d+)\/problem\/)([a-z0-9]+)(?:\/|$)/i)))
    key='cf:'+(match[1]||match[2])+':'+match[3].toUpperCase();
  return {url,host,key};
}

function link(value){
  if(!value)return '';
  const result=parseLink(value);
  if(!result)throw Error('Enter a valid http or https problem link without credentials.');
  return result.key||result.url.href;
}

function readableTitle(raw){
  if(!raw)return '';
  let text;
  try{text=decodeURIComponent(raw);}catch{return '';}
  return text.replace(/\.(?:html?|php)$/i,'').replace(/[-_\s]+/g,' ').trim()
    .replace(/(^| )([a-z])/g,s=>s.toUpperCase()).slice(0,300);
}

// Resolve locally. A pasted URL is data only and is never fetched.
function problemDetails(value){
  const parsed=parseLink(value);
  if(!parsed)return null;
  const {url,host,key}=parsed;
  const source=platforms.get(host)||host;
  const entry=key&&require('./catalog.json')[key];
  if(entry)return {source,title:entry[0],difficulty:entry[1]||'',matched:true};

  const parts=url.pathname.split('/').filter(Boolean);
  let title='';
  if(key.startsWith('lc:'))title=readableTitle(key.slice(3));
  else if(key.startsWith('cses:'))title='CSES '+key.slice(5);
  else if(key.startsWith('cf:'))title='Codeforces '+key.slice(3).replace(':','');
  else if(source==='AtCoder'&&parts[2]==='tasks'&&parts[3])title=parts[3].replaceAll('_',' ').toUpperCase();
  else{
    const slug=url.pathname.match(/\/(?:problems?|challenges|tasks|exercises)\/([^/]+)/i)?.[1];
    const name=slug||parts.at(-1);
    if(name&&!/^(?:problems?|problemset|description|tasks?|challenges|index(?:\.html?)?)$/i.test(name)){
      if(source==='CodeChef'||source==='SPOJ')title=name;
      else if(/^\d+$/.test(name))title=source+' '+name;
      else title=readableTitle(name);
    }
  }
  return {source,title:title.slice(0,300),difficulty:'',matched:false};
}
module.exports={link,problemDetails};
