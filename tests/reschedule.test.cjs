'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Store=require('../app/store.cjs');
const {add}=require('../app/schedule.cjs');
const {buildWorkbook,parseWorkbook,readWorkbook}=require('../app/workbook.cjs');

const day='2026-12-31';
function fixture(t,start=day,file=':memory:'){
  const f={today:start};
  const db=f.db=new Store(file,()=>f.today);
  t.after(()=>db.close());
  f.save=(title,delay=1)=>db.save({title,source:'Book',solved:add(f.today,-delay),insight:'Check both bounds.'}).id;
  f.move=(kind='skip',span=3)=>db.reschedule(db.previewSchedule(kind,span));
  f.grade=(id,rating='Got it')=>db.grade(id,rating,'',f.today);
  f.current=()=>db.snapshot().activity.at(-1);
  return f;
}
function folder(){
  fs.mkdirSync('.qa',{recursive:true});
  return fs.mkdtempSync(path.resolve('.qa/schedule-'));
}
async function roundTrip(t,f){
  const before=f.db.snapshot(true);
  const file=path.join(folder(),'scheduled.xlsx');
  const wb=buildWorkbook(before);
  assert.equal(wb.getWorksheet('Problems').getCell('E5').value,7);
  await wb.xlsx.writeFile(file);
  const dest=fixture(t,f.today);
  dest.db.replace(await readWorkbook(file,f.today));
  assert.deepEqual(dest.db.snapshot(true),before);
  assert.deepEqual(dest.db.snapshot(),f.db.snapshot());
  return dest;
}

test('Balance 12 overdue across 4, 2, 3 existing reviews and assign the oldest first',t=>{
  const f=fixture(t,add(day,-2)),{db}=f;
  for(const [i,n] of [4,2,3].entries()){
    f.today=add(day,i-2);
    for(let j=0;j<n;j++)f.grade(f.save('Scheduled '+i+'-'+j));
  }
  const ids=Array.from({length:12},(_,i)=>f.save('Old '+i,15-i));
  db.archive(f.save('Archived',20),true);
  const before=db.snapshot(true);
  const preview=db.previewSchedule('backlog',3);
  assert.deepEqual(db.snapshot(true),before);
  assert.deepEqual(preview.days.map(d=>d.scheduled),[4,2,3]);
  assert.deepEqual(preview.days.map(d=>d.added),[3,5,4]);
  assert.deepEqual(preview.moves.map(m=>m.problem),ids);
  assert.deepEqual(preview.moves.map(m=>m.next),[1,1,1,2,2,2,2,2,3,3,3,3].map(n=>add(day,n)));
  const batch=db.reschedule(preview);
  assert.deepEqual(db.snapshot().reviews,before.reviews);
  assert.equal(f.current().moved,12);
  assert.equal(f.current().state,'open'); // one archived obligation
  assert.throws(()=>db.reschedule(preview));
  db.undoSchedule(batch);
  assert.deepEqual(db.snapshot(true),before);
});

test('Skipped days keep real grades, never advance intervals, and persist through Excel and later grading',async t=>{
  const f=fixture(t),{db}=f;
  const old=f.save('Old',8),fresh=f.save('Fresh'),done=f.save('Done');
  const grade=f.grade(done);
  const batch=f.move('skip',1);
  assert.equal(db.problem(old).due,add(day,1));
  assert.equal(db.problem(fresh).due,add(day,1));
  assert.equal(db.problem(done).due,grade.next);
  assert.equal(db.problem(old).interval,1);
  assert.equal(f.current().state,'skipped');
  assert.equal(f.current().completed,1);
  assert.equal(f.current().moved,2);
  assert.throws(()=>f.grade(old),/not due/);
  const restored=await roundTrip(t,f);
  restored.db.undoSchedule(batch);
  assert.equal(restored.db.problem(old).due,add(day,-7));
  assert.equal(restored.current().state,'open');
  f.today=add(day,3);
  const later=f.grade(old);
  assert.equal(later.interval,3);
  assert.equal(later.next,add(f.today,3));
  assert.equal(later.due,add(day,1));
  assert.equal(db.snapshot().reschedules.find(r=>r.problem===old).due,add(day,-7));
  assert.deepEqual(db.snapshot().activity.map(a=>a.state),['skipped','missed','missed','open']);
  assert.throws(()=>db.undoSchedule(batch),/already/);
  assert.equal(db.snapshot().undoable.length,0);
  await roundTrip(t,f);
});

test('Backlog leaves new reviews and past misses intact. Only actual reviews can earn green',t=>{
  const f=fixture(t),{db}=f;
  f.save('Missed');
  f.today=add(day,2);
  const fresh=f.save('New');
  const batch=f.move('backlog',7);
  assert.equal(db.problem(fresh).due,f.today);
  assert.deepEqual(db.snapshot().activity.map(a=>a.state),['missed','missed','open']);
  f.grade(fresh);
  assert.equal(f.current().state,'consistent');
  db.undoSchedule(batch);
  assert.equal(f.current().state,'open');
  const g=fixture(t);
  g.save('Backlog only',2);
  g.move('backlog',3);
  assert.equal(g.current().state,'rest');
  assert.equal(g.current().completed,0);
});

test('Undo after midnight restores dates and open-day carryover without rewriting closed days',async t=>{
  const file=path.join(folder(),'test.sqlite');
  const f=fixture(t,day,file);
  const old=f.save('Old',5),other=f.save('Other');
  const batch=f.move('skip',3);
  const g=fixture(t,add(day,1),file);
  assert.equal(g.current().fresh,1);
  assert.equal(g.db.snapshot().undoable[0].batch,batch);
  g.db.undoSchedule(batch);
  assert.equal(g.current().fresh,0);
  assert.equal(g.current().carry,2);
  assert.equal(g.db.problem(old).due,add(day,-4));
  assert.equal(g.db.problem(other).due,day);
  assert.equal(g.db.snapshot().activity[0].state,'skipped');
  g.grade(old);
  g.move('backlog',1);
  await roundTrip(t,g);
});

test('Reversing nested redistributions in order and restoring a linked drawing',async t=>{
  const f=fixture(t),{db}=f;
  const id=f.save('Example',2);
  const png=fs.readFileSync('app/icon.png').toString('base64');
  const sketch=db.sketches.save({title:'Trace',drawing:{type:'sketch',png,strokes:[{tool:'line',color:'#265ada',size:4,points:[0,0,20,25]}]}});
  db.sketches.setProblems(sketch,[id]);
  const first=f.move('backlog',1);
  f.today=add(day,1);
  const second=f.move('skip',1);
  assert.throws(()=>db.undoSchedule(first));
  f.today=add(day,2);
  db.undoSchedule(second);
  db.undoSchedule(first);
  assert.equal(db.problem(id).due,add(day,-1));
  assert.equal(f.current().carry,1);
  await roundTrip(t,f);
});

test('Invalid, stale and tampered previews do not change the schedule',t=>{
  const f=fixture(t),{db}=f;
  assert.throws(()=>db.previewSchedule('skip',3),/no unfinished/);
  f.save('First');
  assert.throws(()=>db.previewSchedule('backlog',3),/no overdue/);
  assert.throws(()=>db.previewSchedule('skip',2),/valid/);
  assert.throws(()=>db.previewSchedule('other',7),/valid/);
  const preview=db.previewSchedule('skip',7);
  const changed=structuredClone(preview);
  changed.moves[0].next=add(day,4);
  const before=db.snapshot(true);
  assert.throws(()=>db.reschedule(changed),/schedule changed/);
  assert.deepEqual(db.snapshot(true),before);
  f.save('Second');
  assert.throws(()=>db.reschedule(preview),/schedule changed/);
  f.today=add(day,1);
  assert.throws(()=>db.reschedule(preview),/date changed/);
  assert.deepEqual(db.snapshot().reschedules,[]);
});

test('Broken Excel schedule history is rejected before replacement',t=>{
  const f=fixture(t);
  f.save('One');
  f.save('Two',2);
  f.move('skip',3);
  const state=f.db.snapshot(true);
  for(const [sheet,cell,value] of [
    ['Problems','I5',4],['Reschedules','D8','fake'],['Reschedules','E8',2],
    ['Reschedules','F8','unknown'],['Reschedules','G8','2020-01-01'],
    ['Reschedules','H8',day],['Reschedules','I8',day],['Activity','G8',0],['Activity','H8','No']
  ]){
    const wb=buildWorkbook(state);
    wb.getWorksheet(sheet).getCell(cell).value=value;
    assert.throws(()=>parseWorkbook(wb,day),/Reschedules|Activity/);
  }
  const wb=buildWorkbook(state);
  wb.removeWorksheet(wb.getWorksheet('Reschedules').id);
  assert.throws(()=>parseWorkbook(wb,day),/Reschedules/);
  assert.deepEqual(f.db.snapshot(true),state);
});
