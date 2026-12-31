'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Store=require('../app/store.cjs');
const {buildWorkbook,parseWorkbook,readWorkbook}=require('../app/workbook.cjs');
const day='2026-12-30';
const png=fs.readFileSync(path.resolve('app/icon.png')).toString('base64');
const blocks=[
  {type:'code',language:'cpp',text:'  if (x < y && i > 0) {\n\treturn arr[i];\n  }\n'},
  {type:'text',text:'Check duplicates first.'},
  {type:'image',png},
  {type:'sketch',png,background:png,strokes:[
    {tool:'arrow',color:'#265ada',points:[2,8,99,72],size:4},
    {tool:'label',color:'#18283e',points:[25,54],text:'A < B',size:4}
  ]}
];
const problem={source:'Practice',title:'Find a pair',solved:'2026-12-29',insight:'Compare the two ends.',blocks};
function workspace(){
  fs.mkdirSync('.qa',{recursive:true});
  return fs.mkdtempSync(path.resolve('.qa/insight-'));
}
function storeFor(t,file=':memory:'){
  const db=new Store(file,()=>day);
  t.after(()=>db.close());
  return db;
}
test('Media, notes and code never satisfy the written requirement',t=>{
  const store=storeFor(t);
  for(const insight of ['',null,' \t\n','\u200b'])assert.throws(()=>store.save({...problem,insight}),/key insight/);
  assert.equal(store.snapshot().problems.length,0);
  const {id}=store.save(problem);
  assert.throws(()=>store.save({...problem,id,insight:' ',blocks:[]}),/key insight/);
  assert.deepEqual(store.blocks(id),blocks);
});
test('Blocks load on demand, retain exact order on restart and can be removed without rescheduling',t=>{
  const file=path.join(workspace(),'library.sqlite');
  const store=new Store(file,()=>day);
  const {id}=store.save(problem);
  store.grade(id,'Got it','',day);
  const before=store.snapshot();
  assert.ok(before.problems[0].hasBlocks);
  assert.equal(before.problems[0].blocks,undefined);
  store.close();
  const reopened=storeFor(t,file);
  assert.deepEqual(reopened.blocks(id),blocks);
  reopened.save({...problem,id,blocks:[blocks[2],blocks[0]]});
  assert.deepEqual(reopened.blocks(id),[blocks[2],blocks[0]]);
  reopened.save({...problem,id,blocks:[]});
  assert.deepEqual(reopened.blocks(id),[]);
  const after=reopened.snapshot();
  assert.equal(after.problems[0].due,before.problems[0].due);
  assert.deepEqual(after.reviews,before.reviews);
  assert.ok(!after.problems[0].hasBlocks);
});
test('Invalid media and code fail atomically',t=>{
  const store=storeFor(t);
  const {id}=store.save(problem);
  const before=store.snapshot(true);
  for(const block of [{type:'image',png:'data:text/html,hello'}, {type:'html'}, {...blocks[0],language:'bogus'},
    {...blocks[0],text:'  '},{...blocks[3],strokes:[{...blocks[3].strokes[0],points:[999,10]}]}]){
    assert.throws(()=>store.save({...problem,id,blocks:[block],patterns:'New label',title:'Edited'}));
    assert.deepEqual(store.snapshot(true),before);
  }
});
test('Excel restores the original drawing strokes, image bytes, code indentation and text',async t=>{
  const db=storeFor(t);
  const {id}=db.save(problem);
  db.save({...problem,title:'Another',blocks:[blocks[0]]});
  const state=db.snapshot(true);
  const file=path.join(workspace(),'insights.xlsx');
  const wb=buildWorkbook(state),sheet=wb.getWorksheet('Insights');
  assert.equal(wb.getWorksheet('Problems').getCell('E5').value,6);
  assert.equal(sheet.getImages().length,1);
  assert.equal(wb.getWorksheet('Sketches').getImages().length,1);
  assert.ok(wb.getWorksheet('Sketches').columnCount>9);
  await wb.xlsx.writeFile(file);
  const data=await readWorkbook(file,day);
  db.save({...problem,id,blocks:[]});
  db.replace(data);
  assert.deepEqual(db.snapshot(true),state);
  db.replace({...data,problems:data.problems.map(p=>({...p,blocks:[]}))});
  assert.deepEqual(db.blocks(id),[]);
});
test('Reject broken Excel media, missing insight rows and a missing explanation before restore',t=>{
  const db=storeFor(t);
  db.save(problem);
  const data=db.snapshot(true);
  for(const [sheet,cell,value] of [['Insights','H4',null],['Insights','C3',1],['Problems','K8',' '],['Problems','G5',10]]){
    const wb=buildWorkbook(data);
    wb.getWorksheet(sheet).getCell(cell).value=value;
    assert.throws(()=>parseWorkbook(wb,day),/Insights/);
  }
  const wb=buildWorkbook(data);
  wb.removeWorksheet(wb.getWorksheet('Insights').id);
  assert.throws(()=>parseWorkbook(wb,day),/Insights/);
});

test('Shared drawings keep their positions across edits, copies, detach and restore',async t=>{
  const db=storeFor(t);
  const {id:a}=db.save(problem);
  const {id:b}=db.save({...problem,title:'Another',blocks:[blocks[1]]});
  const [first]=db.snapshot().sketches;
  assert.deepEqual(first.problemIds,[a]);
  assert.ok(!first.drawing);
  const second=db.sketches.save({title:'Scratch',drawing:blocks[3]});
  db.sketches.setProblems(first.id,[b,a]);
  db.sketches.setProblems(second,[a,b]);
  assert.throws(()=>db.sketches.remove(first.id),/Detach/);
  const edited={...db.sketches.get(first.id),edited:true,title:'Shared',strokes:blocks[3].strokes.slice(1)};
  db.save({...problem,id:a,blocks:[edited,blocks[2],{type:'sketch',sketchId:second},blocks[0]]});
  assert.equal(db.blocks(b)[1].strokes.length,1);
  assert.equal(db.blocks(b)[2].strokes.length,2);
  const prior=db.snapshot(true);
  assert.throws(()=>db.sketches.setProblems(first.id,[a,'unknown']));
  assert.throws(()=>db.save({...problem,id:a,blocks:[edited,edited]}),/already/);
  assert.deepEqual(db.snapshot(true),prior);
  db.sketches.setProblems(first.id,[b]);
  assert.deepEqual(db.blocks(a),[blocks[2],blocks[3],blocks[0]]);
  db.sketches.setProblems(first.id,[a,b]);
  assert.equal(db.blocks(a,'editor')[3].title,'Shared');
  const copy=db.sketches.save({title:'Own copy',drawing:edited});
  const state=db.snapshot(true);
  const pathXlsx=path.join(workspace(),'shared.xlsx');
  await buildWorkbook(state).xlsx.writeFile(pathXlsx);
  db.sketches.remove(copy);
  db.replace(await readWorkbook(pathXlsx,day));
  assert.deepEqual(db.snapshot(true),state);
  assert.ok(db.snapshot().sketches.find(s=>s.id===copy).problemIds.length===0);
  db.sketches.save({id:first.id,title:'Edited',drawing:blocks[3]});
  assert.equal(db.blocks(a).at(-1).strokes.length,2);
  assert.equal(db.blocks(b)[1].strokes.length,2);
  assert.equal(db.sketches.get(copy).strokes.length,1);
});

test('Standalone sketch survives Excel with no problems. Damaged sources and links are rejected',async t=>{
  const db=storeFor(t);
  db.sketches.save({title:'Loose',drawing:blocks[3]});
  const state=db.snapshot(true);
  const file=path.join(workspace(),'drawings.xlsx');
  await buildWorkbook(state).xlsx.writeFile(file);
  db.replace(await readWorkbook(file,day));
  assert.deepEqual(db.snapshot(true),state);
  db.save(problem);
  for(const [sheet,cell,value] of [['Sketches','H2',null],['Sketches','A2',''],['Insights','G5','unknown'],['Problems','H5',12]]){
    const wb=buildWorkbook(db.snapshot(true));
    wb.getWorksheet(sheet).getCell(cell).value=value;
    assert.throws(()=>parseWorkbook(wb,day),/Sketches|Insights/);
  }
});

test('Attaching does not bypass the written insight requirement or change the review schedule',t=>{
  const db=storeFor(t);
  const {id}=db.save({...problem,blocks:[]});
  const sketch=db.sketches.save({title:'Pair',drawing:blocks[3]});
  const before=db.snapshot();
  db.sketches.setProblems(sketch,[id]);
  assert.ok(db.problem(id).hasBlocks);
  assert.deepEqual(db.snapshot().activity,before.activity);
  db.sketches.setProblems(sketch,[]);
  assert.deepEqual(db.snapshot(),before);
  db.run("UPDATE problems SET insight='' WHERE id=?",id);
  assert.throws(()=>db.sketches.setProblems(sketch,[id]),/key insight/);
  assert.deepEqual(db.blocks(id),[]);
});

test('Older inline SQLite sketches and version 5 workbook sketches become editable library items once',t=>{
  const file=path.join(workspace(),'old.sqlite');
  const old=new Store(file,()=>day);
  const {id}=old.save({...problem,blocks:[blocks[0]]});
  old.run('UPDATE insight_blocks SET content=? WHERE problem=?',JSON.stringify(blocks),id);
  old.db.exec('DROP TABLE problem_sketches; DROP TABLE sketches');
  old.close();
  const migrated=new Store(file,()=>day);
  assert.deepEqual(migrated.blocks(id),blocks);
  assert.deepEqual(migrated.snapshot().sketches[0].problemIds,[id]);
  const legacy=migrated.snapshot(true);
  migrated.close();
  const db=storeFor(t,file);
  assert.deepEqual(db.snapshot(true),legacy);
  const backups=path.join(path.dirname(file),'Backups');
  const files=fs.readdirSync(backups);
  assert.equal(files.length,1);
  const backup=new (require('node:sqlite').DatabaseSync)(path.join(backups,files[0]),{readOnly:true});
  assert.deepEqual(JSON.parse(backup.prepare('SELECT content FROM insight_blocks').get().content),blocks);
  backup.close();
  delete legacy.sketches;
  legacy.problems[0].blocks=blocks;
  const book=buildWorkbook(legacy);
  assert.equal(book.getWorksheet('Problems').getCell('E5').value,5);
  db.replace(parseWorkbook(book,day));
  assert.equal(db.snapshot().sketches.length,1);
  assert.deepEqual(db.blocks(id),blocks);
});
