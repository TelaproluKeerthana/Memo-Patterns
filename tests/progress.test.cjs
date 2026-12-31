const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Store=require('../app/store.cjs');
const {advance,add,isDay,steps,link}=require('../app/schedule.cjs');
const {readWorkbook,buildWorkbook,parseWorkbook}=require('../app/workbook.cjs');

function fixture(t,day='2026-12-29'){
  const state={day};
  const store=state.store=new Store(':memory:',()=>state.day);
  t.after(()=>store.close());
  state.save=(title,solved=state.day,other={})=>store.save({title,source:'Study group',solved,insight:'Check the boundary first.',...other}).id;
  state.grade=(id,rating='Got it',note)=>store.grade(id,rating,note,state.day);
  state.current=()=>store.snapshot().activity.at(-1);
  state.queue=()=>store.snapshot().problems.filter(p=>p.status==='Active' && p.due<=state.day);
  return state;
}
function folder(){
  fs.mkdirSync('.qa',{recursive:true});
  return fs.mkdtempSync(path.resolve('.qa/unit-'));
}
test('Theme defaults to Midnight on upgrade and stays local through restart and restore',t=>{
  const file=path.join(folder(),'appearance.sqlite');
  const open=()=>new Store(file,()=>'2026-12-29');
  const legacy=open();
  legacy.save({source:'Book',title:'Graphs',solved:'2025-01-01',insight:'Track visited nodes.'});
  legacy.setVisibility({difficulty:false,patterns:true});
  const progress=legacy.snapshot(true);
  legacy.db.exec('DROP TABLE appearance; DROP TABLE problem_notes');
  legacy.close();
  const upgraded=open();
  assert.equal(upgraded.snapshot().theme,'midnight');
  assert.equal('theme' in progress,false);
  assert.deepEqual(upgraded.snapshot(true),progress);
  upgraded.setTheme('classic');
  assert.throws(()=>upgraded.setTheme('invalid'),/Choose/);
  upgraded.close();
  const reopened=open();
  t.after(()=>reopened.close());
  assert.equal(reopened.snapshot().theme,'classic');
  reopened.replace(progress);
  assert.equal(reopened.theme(),'classic');
  assert.deepEqual(reopened.visibility(),{difficulty:false,patterns:true});
  reopened.setTheme('midnight');
  assert.deepEqual(reopened.snapshot(true),progress);
});
test('Tiger Aqua upgrades either saved theme and stays local across restart and restore',t=>{
  for(const original of ['classic','midnight']){
    const file=path.join(folder(),'appearance.sqlite');
    const open=()=>new Store(file,()=>'2026-12-29');
    const previous=open();
    previous.save({title:'Binary trees',source:'Book',solved:'2026-12-26',insight:'Check both bounds.'});
    const progress=previous.snapshot(true);
    previous.db.exec("DROP TABLE appearance; CREATE TABLE appearance (id INTEGER PRIMARY KEY CHECK(id=1), theme TEXT NOT NULL CHECK(theme IN ('midnight','classic'))) STRICT");
    previous.run('INSERT INTO appearance VALUES (1,?)',original);
    previous.close();
    const upgraded=open();
    assert.equal(upgraded.theme(),original);
    upgraded.setTheme('aqua');
    assert.throws(()=>upgraded.setTheme('unknown'),/Choose/);
    upgraded.close();
    const restarted=open();
    t.after(()=>restarted.close());
    assert.equal(restarted.snapshot().theme,'aqua');
    assert.deepEqual(restarted.snapshot(true),progress);
    restarted.replace(parseWorkbook(buildWorkbook(progress),'2026-12-29'));
    assert.equal(restarted.theme(),'aqua');
    restarted.setTheme('classic');
    assert.equal(restarted.theme(),'classic');
  }
});
test('Local date arithmetic and all rating transitions',()=>{
  assert.equal(add('2024-02-28',1),'2024-02-29');
  assert.equal(add('2026-12-31',1),'2027-01-01');
  assert.equal(isDay('2026-02-29'),false);
  assert.deepEqual(steps.map(n=>advance(n,'Got it')),[3,7,14,30,60,60]);
  for(const step of steps){
    assert.equal(advance(step,'Hard'),step);
    assert.equal(advance(step,'Again'),1);
  }
});
test('Duplicate hints preserve distinct links, sources and explicit exceptions',t=>{
  const {store}=fixture(t);
  const base={source:'LeetCode',title:'Two Sum',solved:'2026-12-28',url:'https://leetcode.com/problems/two-sum/',insight:'Check complements.'};
  const {id}=store.save(base);
  assert.equal(store.save({...base,title:'Alternative',url:base.url+'description/?start=2'}).duplicate,id);
  assert.equal(store.save({...base,url:''}).duplicate,id);
  assert.ok(store.save({...base,url:'',allowDuplicate:true}).id);
  assert.equal(link('https://cses.fi/problemset/task/1083'),link('https://cses.fi/problemset/task/1083/'));
  assert.notEqual(link('https://practice.test/?task=x'),link('https://practice.test/?task=y'));
  assert.throws(()=>store.save({...base,url:'file:///c:/downloads/foo'}));
  assert.throws(()=>store.save({...base,solved:'2030-01-01',allowDuplicate:true}));
  assert.equal(store.save({...base,id,title:'Edited'}).id,id);
  assert.equal(store.problem(id).title,'Edited');
});
test('12 overdue plus 3 due stay in order, and 14 of 15 counts as missed',t=>{
  const f=fixture(t);
  for(let n=1;n<=15;n++)f.save('Problem '+n,add(f.day,n<=3?-1:-n));
  const queue=f.queue();
  assert.equal(queue.length,15);
  assert.equal(queue[0].title,'Problem 15');
  assert.deepEqual([f.current().carry,f.current().fresh],[12,3]);
  for(const p of queue.slice(0,14))f.grade(p.id);
  assert.equal(f.current().state,'open');
  f.day=add(f.day,1);
  assert.equal(f.queue().length,1);
  assert.equal(f.store.snapshot().activity[0].state,'missed');
  f.grade(queue[14].id);
  assert.equal(f.current().state,'consistent');
  assert.equal(f.store.snapshot().activity[0].state,'missed');
});
test('Newly due and overdue counts and undo when 15 are due',t=>{
  const f=fixture(t);
  for(let i=0;i<15;i++)f.save('P'+i,add(f.day,i<12?-4:-1));
  assert.deepEqual([f.current().carry,f.current().fresh],[12,3]);
  const rows=f.queue();
  assert.equal(rows.length,15);
  for(const r of rows.slice(0,-1))f.grade(r.id);
  assert.equal(f.current().state,'open');
  const last=f.grade(rows.at(-1).id,'Again');
  assert.equal(f.current().state,'consistent');
  assert.throws(()=>f.grade(rows[0].id));
  f.store.undo(last.id);
  assert.equal(f.current().state,'open');
  assert.equal(f.queue().length,1);
  assert.equal(f.current().completed,14);
});
test('Late review uses actual date and closed dates stay frozen over a break',t=>{
  const f=fixture(t,'2026-12-20');
  const id=f.save('Late');
  assert.equal(f.current().state,'rest');
  assert.throws(()=>f.grade(id));
  f.day='2026-12-21';
  f.grade(id);
  f.day='2026-12-27';
  assert.equal(f.queue().length,1);
  const result=f.grade(id);
  assert.equal(result.due,'2026-12-24');
  assert.equal(result.next,'2027-01-03');
  assert.deepEqual(f.store.snapshot().activity.map(a=>a.state),['rest','consistent','rest','rest','missed','missed','missed','consistent']);
  f.store.undo(result.id);
  assert.equal(f.store.problem(id).interval,3);
  f.grade(id,'Hard');
  assert.equal(f.store.problem(id).due,'2026-12-30');
  f.day='2026-12-28';
  assert.throws(()=>f.store.undo(result.id));
  assert.equal(f.current().state,'rest');
});
test('Archiving a due item never earns a green day, including after a restart',t=>{
  const f=fixture(t,'2024-02-28');
  const id=f.save('Offline','2024-02-27');
  f.store.archive(id,true);
  assert.equal(f.current().state,'open');
  f.day='2024-03-02';
  f.store.archive(id,false);
  assert.deepEqual(f.store.snapshot().activity.map(a=>a.state),['missed','rest','rest','open']);
  f.grade(id);
  f.day='2025-05-02';
  assert.equal(f.store.snapshot().activity.length,365);
  assert.equal(f.queue().length,1);
});
test('SQLite persists across restart, and failed imports roll back completely',()=>{
  const tmp=folder(), filename=path.join(tmp,'memo.sqlite');
  let db=new Store(filename,()=> '2026-12-29');
  db.save({title:'Permanent',source:'Book',solved:'2026-12-01',insight:'Use a stack.'});
  const before=db.snapshot(true);
  db.backup(path.join(tmp,'backup.sqlite'));
  db.close();
  db=new Store(filename,()=> '2026-12-29');
  assert.deepEqual(db.snapshot(true),before);
  const broken=structuredClone(before);
  broken.problems.push(broken.problems[0]);
  assert.throws(()=>db.replace(broken));
  assert.deepEqual(db.snapshot(true),before);
  db.close();
  const copy=new Store(path.join(tmp,'backup.sqlite'),()=> '2026-12-29');
  assert.deepEqual(copy.snapshot(true),before);
  copy.close();
});
test('Workbook round trip including notes, links, Unicode, archives, carryover, review and calendar',async t=>{
  const f=fixture(t);
  const first=f.save('Sum','2026-12-24',{insight:'=1+2\nNext line 🪴',url:'https://judge.example/?a=123&b=789',patterns:'DP, Graph'});
  const second=f.save('私の問題','2026-12-27',{difficulty:'800',mistake:'miss',prompt:'p. 159',approach:'Sort\nSweep',complexity:'O(n log n)',recognition:'Intervals overlap.'});
  f.grade(second,'Again','Note\nsecond line');
  f.day='2026-12-31';
  f.grade(first,'Hard','remember');
  f.store.archive(second,true);
  f.save('First solve');
  const data=f.store.snapshot(true);
  const book=buildWorkbook(data);
  const file=path.join(folder(),'export.xlsx');
  await book.xlsx.writeFile(file);
  const restore=await readWorkbook(file,f.day);
  const dest=fixture(t,f.day);
  dest.store.replace(restore);
  dest.store.replace(restore);
  assert.deepEqual(dest.store.snapshot(true),data);
  assert.deepEqual(dest.store.snapshot(),f.store.snapshot());
  dest.store.undo(restore.reviews[0].id);
  assert.equal(dest.current().completed,0);
});
test('Large open day workloads survive Excel cell limits',async t=>{
  const f=fixture(t);
  f.save('Template','2026-12-28');
  const sample=f.store.snapshot(true);
  const p=sample.problems[0];
  sample.problems=Array.from({length:999},(_,i)=>({...p,id:require('node:crypto').randomUUID(),title:'Problem '+i}));
  sample.activity[0].ids=JSON.stringify(sample.problems.map(p=>p.id));
  sample.activity[0].fresh=sample.problems.length;
  const file=path.join(folder(),'large.xlsx');
  await buildWorkbook(sample).xlsx.writeFile(file);
  const restored=await readWorkbook(file,f.day);
  assert.equal(restored.activity[0].ids,sample.activity[0].ids);
});
test('Original workbook and older files with no daily records',async t=>{
  const sample=path.join('outputs',fs.readdirSync('outputs')[0],'MemoPatterns-example.xlsx');
  const f=fixture(t,'2026-12-30');
  const data=await readWorkbook(sample,f.day);
  f.store.replace(data);
  assert.equal(data.problems.length,6);
  assert.equal(data.reviews.length,7);
  assert.equal(f.store.snapshot().activity[0].day,'2026-12-29');
  assert.deepEqual(f.queue().map(p=>p.title),['Missing Number','Valid Parentheses','Merge two sorted arrays']);
});
test('Malformed restores identify missing columns, bad references, dates, counts and formulas',t=>{
  const f=fixture(t);
  const id=f.save('Problem','2026-12-28');
  f.grade(id);
  for(const [sheet,cell,value,pattern] of [
    ['Reviews','C8','no-such-id',/unknown Problem ID/],['Problems','E8','2026-02-29',/Problems row 8/],
    ['Problems','F8',14,/review history/],['Activity','E8',2,/Activity row 8/],
    ['Problems','B7','missing',/row 7/],['Reviews','I8',{formula:'1+1'},/Formulas/]
  ]){
    const book=buildWorkbook(f.store.snapshot(true));
    book.getWorksheet(sheet).getCell(cell).value=value;
    assert.throws(()=>parseWorkbook(book,f.day),pattern);
  }
  assert.equal(f.store.snapshot().reviews.length,1);
});
