'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {add}=require('./schedule.cjs');

const windows=[1,3,7];
const actions=['skip','backlog'];

// First balance the number of slots on each day. Then fill those slots in
// chronological order so the oldest review never lands behind a newer one.
function plan(db,day,kind,span){
  if(!actions.includes(kind)||!windows.includes(span))throw Error('Choose a schedule and a valid number of days.');
  const rows=db.all("SELECT id,due FROM problems WHERE status='Active' AND due<=? ORDER BY due,title COLLATE NOCASE,id",add(day,span));
  const days=Array.from({length:span},(_,i)=>({day:add(day,i+1),scheduled:0,added:0}));
  const buckets=new Map(days.map(d=>[d.day,d]));
  const queue=[];
  for(const p of rows){
    if(p.due>day)buckets.get(p.due).scheduled++;
    else if(kind==='skip'||p.due<day)queue.push(p);
  }
  if(!queue.length)throw Error(kind==='skip'?'There are no unfinished reviews today.':'There are no overdue reviews.');
  for(let i=0;i<queue.length;i++){
    const best=days.reduce((a,b)=>a.scheduled+a.added<=b.scheduled+b.added?a:b);
    best.added++;
  }
  let index=0;
  const moves=[];
  for(const d of days)for(let i=0;i<d.added;i++){
    const p=queue[index++];
    moves.push({problem:p.id,due:p.due,next:d.day});
  }
  return {day,kind,span,days,moves};
}

function insertMove(db,r){
  db.run('INSERT INTO reschedules (batch,day,kind,span,problem,due,next,undone) VALUES (?,?,?,?,?,?,?,?)',
    r.batch,r.day,r.kind,r.span,r.problem,r.due,r.next,r.undone);
}

function applyPlan(db,preview){
  return db.change(day=>{
    if(preview?.day!==day)throw Error('The date changed. Reopen the schedule preview.');
    const expected=plan(db,day,preview.kind,preview.span);
    if(!isDeepStrictEqual(preview,expected))throw Error('The schedule changed. Reopen the preview to see the new dates.');
    const batch=randomUUID();
    for(const move of expected.moves){
      insertMove(db,{...move,batch,day,kind:expected.kind,span:expected.span,undone:''});
      db.run('UPDATE problems SET due=? WHERE id=?',move.next,move.problem);
    }
    return batch;
  });
}

// Reviews and further moves strictly advance a problem's due date. A batch
// remains reversible while every problem is still at its assigned date.
function undoableBatches(moves,problems){
  const due=new Map(problems.map(p=>[p.id,p.due]));
  const batches=new Map();
  for(const r of moves){
    if(r.undone)continue;
    if(!batches.has(r.batch))batches.set(r.batch,{batch:r.batch,day:r.day,kind:r.kind,count:0});
    if(due.get(r.problem)!==r.next)batches.set(r.batch,null);
    const batch=batches.get(r.batch);
    if(batch)batch.count++;
  }
  return [...batches.values()].filter(Boolean);
}

function undoPlan(db,batch){
  db.change(day=>{
    const moves=db.all("SELECT r.*,p.due AS current FROM reschedules r JOIN problems p ON p.id=r.problem WHERE batch=? AND undone=''",batch);
    if(!moves.length||moves.some(r=>r.current!==r.next))
      throw Error('These reviews have already been completed, moved again or restored.');
    // A review due today might already be in the open day's totals. Once
    // restored to its older date it counts as carried over, not newly due.
    const ids=new Set(JSON.parse(db.one('SELECT ids FROM activity WHERE day=?',day).ids));
    let reclassified=0;
    for(const r of moves){
      if(r.next===day&&ids.has(r.problem))reclassified++;
      db.run('UPDATE problems SET due=? WHERE id=?',r.due,r.problem);
    }
    if(reclassified)db.run('UPDATE activity SET fresh=fresh-?,carry=carry+? WHERE day=?',reclassified,reclassified,day);
    if(moves[0].day===day)db.run('DELETE FROM reschedules WHERE batch=?',batch);
    else db.run('UPDATE reschedules SET undone=? WHERE batch=?',day,batch);
  });
}

// Keep the original workload in Activity, even after a move. An undo on a
// later day changes the schedule going forward and preserves closed squares.
function moveTotals(moves){
  const totals=new Map();
  for(const r of moves){
    if(!totals.has(r.day))totals.set(r.day,{moved:0,movedFresh:0,skipped:false});
    const item=totals.get(r.day);
    item.moved++;
    if(r.due===r.day)item.movedFresh++;
    if(r.kind==='skip')item.skipped=true;
  }
  return totals;
}

module.exports={windows,actions,plan,applyPlan,undoPlan,undoableBatches,insertMove,moveTotals};
