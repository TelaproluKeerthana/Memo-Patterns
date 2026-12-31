'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {problemDetails,link}=require('../app/problem-links.cjs');
const Store=require('../app/store.cjs');
const {buildWorkbook,parseWorkbook}=require('../app/workbook.cjs');

test('Offline metadata preserves exact titles and source-specific difficulty',()=>{
  for(const [path,source,title,difficulty] of [
    ['www.leetcode.com/problems/lru-cache/description/?env=test#notes','LeetCode','LRU Cache','Medium'],
    ['leetcode.com/contest/example/problems/3sum/','LeetCode','3Sum','Medium'],
    ['leetcode.com/problems/median-of-two-sorted-arrays/solutions','LeetCode','Median of Two Sorted Arrays','Hard'],
    ['cses.fi/problemset/task/1083/','CSES','Missing Number',''],
    ['cses.fi/problemset/task/1069?source=abc','CSES','Repetitions',''],
    ['codeforces.com/problemset/problem/4/A','Codeforces','Watermelon','800'],
    ['codeforces.com/contest/4/problem/a?locale=en','Codeforces','Watermelon','800']
  ])assert.deepEqual(problemDetails('https://'+path),{source,title,difficulty,matched:true});
  assert.equal(link('https://codeforces.com/problemset/problem/4/A'),link('https://codeforces.com/contest/4/problem/A'));
  assert.notEqual(link('https://codeforces.com/contest/4/problem/A'),link('https://codeforces.com/contest/4/problem/B'));
});
test('Unknown links get editable suggestions without guessing a rating or treating lookalike domains as known',()=>{
  for(const [path,source,title] of [
    ['atcoder.jp/contests/abc300/tasks/abc300_a','AtCoder','ABC300 A'],
    ['www.hackerrank.com/challenges/solve-me-first/problem','HackerRank','Solve Me First'],
    ['www.codechef.com/problems/FLOW001','CodeChef','FLOW001'],
    ['study.example/exercises/merge-two-lists?x=1','study.example','Merge Two Lists'],
    ['cses.fi/problemset/task/999999/','CSES','CSES 999999'],
    ['leetcode.com/problems/a-new-question/description/','LeetCode','A New Question'],
    ['leetcode.com.example/problems/two-sum/','leetcode.com.example','Two Sum'],
    ['study.example/','study.example','']
  ])assert.deepEqual(problemDetails('https://'+path),{source,title,difficulty:'',matched:false});
  for(const url of ['','invalid','file:///tasks/1','javascript:1','https://someone@leetcode.com/problems/two-sum','https://p:pwd@example.org/a']){
    assert.equal(problemDetails(url),null);
  }
});
test('Saves and edits require a nonblank key insight before any tag or activity writes',t=>{
  const store=new Store(':memory:',()=>'2026-12-30');
  t.after(()=>store.close());
  const item={source:'Book',title:'Trees',solved:'2026-12-29',patterns:'DFS',difficulty:'Hard'};
  for(const insight of [undefined,'',' \r\n\t '])assert.throws(()=>store.save({...item,insight}),/key insight/);
  assert.equal(store.tags.list().length,0);
  assert.deepEqual(store.snapshot().activity,[]);
  const {id}=store.save({...item,insight:'  Traverse in order.  '});
  const before=store.snapshot(true);
  assert.throws(()=>store.save({...item,id,insight:' ',allowDuplicate:true}),/key insight/);
  assert.deepEqual(store.snapshot(true),before);
  assert.equal(store.problem(id).insight,'Traverse in order.');
});
test('Upgraded notes survive Excel round trips and old backups with blank insights still load',t=>{
  const day='2026-12-30';
  const store=new Store(':memory:',()=>day);
  t.after(()=>store.close());
  const {id}=store.save({title:'Range sum',source:'Book',solved:day,insight:'Use prefix sums.'});
  const wb=buildWorkbook(store.snapshot(true));
  const p=wb.getWorksheet('Problems');
  assert.equal(p.getCell('E5').value,4);
  p.getCell('E5').value=3;
  p.getCell('K8').value=null;
  p.spliceColumns(15,3);
  store.replace(parseWorkbook(wb,day));
  assert.equal(store.problem(id).insight,'');
  assert.equal(store.problem(id).approach,'');
  assert.throws(()=>store.save(store.problem(id)),/key insight/);
  store.save({...store.problem(id),insight:'Subtract prefix sums.',approach:'Scan left to right.',complexity:'O(n)',recognition:'Many queries.'});
  const data=store.snapshot(true);
  store.replace(parseWorkbook(buildWorkbook(data),day));
  assert.deepEqual(store.snapshot(true),data);
});
