'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Store=require('../app/store.cjs');
const {buildWorkbook,parseWorkbook,readWorkbook}=require('../app/workbook.cjs');

const today='2026-12-30';
const open=(filename=':memory:')=>new Store(filename,()=>today);
const saved=(store,title,patterns='',difficulty='')=>store.save({
  title,patterns,difficulty,source:'Practice',solved:'2026-12-28',insight:'Check the base case.'
}).id;
function directory(){
  fs.mkdirSync('.qa',{recursive:true});
  return fs.mkdtempSync(path.resolve('.qa/tags-'));
}

test('User-defined tags exist before any problem and remain after restart',()=>{
  const file=path.join(directory(),'tags.sqlite');
  const s=open(file);
  s.tags.create('Pattern',' Two   pointers ');
  s.tags.create('Difficulty','1200');
  s.tags.create('Difficulty','Two pointers');
  assert.throws(()=>s.tags.create('Pattern','two pointers'),/already exists/);
  assert.throws(()=>s.tags.create('Pattern',' '),/Enter/);
  assert.throws(()=>s.tags.create('Pattern','Array, DP'),/commas/);
  assert.throws(()=>s.tags.create('Other','X'),/Choose/);
  const before=s.snapshot();
  assert.equal(before.tags.length,3);
  assert.deepEqual(before.activity,[]);
  s.close();
  const again=open(file);
  assert.deepEqual(again.snapshot(),before);
  const p=again.problem(saved(again,'Test','two POINTERS, Two pointers, Binary search','1200'));
  assert.equal(p.patterns,'Two pointers, Binary search');
  assert.equal(p.difficulty,'1200');
  again.close();
});

test('A legacy SQLite database migrates labels for active and archived problems exactly once',()=>{
  const db=path.join(directory(),'legacy.sqlite');
  const old=open(db);
  const a=saved(old,'A'),b=saved(old,'B');
  old.archive(b,true);
  old.grade(a,'Got it','History stays',today);
  const history=old.snapshot().reviews;
  old.run("UPDATE problems SET patterns='DP, Hash map', difficulty='Hard' WHERE id=?",a);
  old.run("UPDATE problems SET patterns='dp, Trees,dp', difficulty='800' WHERE id=?",b);
  old.db.exec('DROP TABLE tags');
  old.close();
  const s=open(db);
  assert.equal(s.tags.list().length,5);
  assert.equal(s.problem(b).patterns,'DP, Trees');
  assert.equal(s.problem(b).status,'Archived');
  assert.deepEqual(s.snapshot().reviews,history);
  s.tags.rename('Pattern','DP','Dynamic programming');
  s.close();
  const again=open(db);
  assert.equal(again.tags.list().length,5);
  assert.equal(again.problem(a).patterns,'Dynamic programming, Hash map');
  assert.equal(again.problem(b).patterns,'Dynamic programming, Trees');
  assert.deepEqual(again.snapshot().reviews,history);
  again.close();
});

test('Rename and delete operate on exact category labels only and cannot change review progress',()=>{
  const s=open();
  const a=saved(s,'A','Tree, Segment tree','Tree');
  const b=saved(s,'B','Tree','Medium');
  s.archive(b,true);
  s.grade(a,'Hard','Review note',today);
  const before=s.snapshot(true);
  assert.throws(()=>s.tags.rename('Pattern','Tree','SEGMENT TREE'),/already exists/);
  assert.deepEqual(s.snapshot(true),before);
  s.tags.rename('Pattern','Tree','Trees');
  assert.equal(s.problem(a).patterns,'Trees, Segment tree');
  assert.equal(s.problem(b).patterns,'Trees');
  s.tags.remove('Pattern','Trees');
  assert.equal(s.problem(a).patterns,'Segment tree');
  assert.equal(s.problem(a).difficulty,'Tree');
  assert.equal(s.problem(b).patterns,'');
  s.tags.rename('Difficulty','Medium','MEDIUM');
  s.tags.remove('Difficulty','MEDIUM');
  assert.equal(s.problem(b).difficulty,'');
  const after=s.snapshot(true);
  assert.deepEqual(after.reviews,before.reviews);
  assert.deepEqual(after.activity,before.activity);
  assert.equal(s.problem(a).due,before.problems.find(p=>p.id===a).due);
  s.close();
});

test('Cancelled duplicate entries and edits keep assignments distinct from the reusable list',()=>{
  const s=open();
  const id=saved(s,'Title','DP','700');
  assert.equal(saved(s,'Title','Do not add','Do not add'),undefined);
  assert.equal(s.tags.list().length,2);
  s.save({...s.problem(id),patterns:'',difficulty:'900'});
  assert.equal(s.tags.list().length,3);
  assert.equal(s.problem(id).patterns,'');
  assert.equal(s.problem(id).difficulty,'900');
  assert.throws(()=>s.save({...s.problem(id),patterns:'Space',difficulty:'x'.repeat(301)}));
  assert.equal(s.tags.list().length,3);
  s.close();
});

test('Visibility persists independently of tag assignments, import and export',()=>{
  const file=path.join(directory(),'prefs.sqlite');
  const s=open(file);
  assert.deepEqual(s.visibility(),{patterns:true,difficulty:true});
  saved(s,'A','Sliding window','900');
  const original=s.snapshot(true);
  assert.throws(()=>s.setVisibility({difficulty:'no'}));
  const prefs={patterns:false,difficulty:true};
  s.setVisibility(prefs);
  assert.deepEqual(s.snapshot(true),original);
  s.close();
  const reopened=open(file);
  assert.deepEqual(reopened.snapshot().visibility,prefs);
  reopened.replace(original);
  assert.deepEqual(reopened.visibility(),prefs);
  reopened.setVisibility({patterns:false,difficulty:false});
  assert.deepEqual(reopened.snapshot(true),original);
  reopened.close();
});

test('Current backups include unused tags, version 2 infers them from the problem rows',async()=>{
  const dir=directory(),src=open(),dest=open();
  src.tags.create('Pattern','Unused');
  src.tags.create('Difficulty','1000');
  const file=path.join(dir,'portable.xlsx');
  await buildWorkbook(src.snapshot(true)).xlsx.writeFile(file);
  dest.replace(await readWorkbook(file,today));
  assert.deepEqual(dest.snapshot(),src.snapshot());
  saved(src,'A','Knapsack, DP','1600');
  const data=src.snapshot(true);
  await buildWorkbook(data).xlsx.writeFile(file);
  dest.replace(await readWorkbook(file,today));
  assert.deepEqual(dest.snapshot(),src.snapshot());
  const book=buildWorkbook(data);
  const sheet=book.getWorksheet('Tags');
  sheet.getCell('B13').value='Pattern';
  sheet.getCell('C13').value='dp';
  assert.throws(()=>parseWorkbook(book,today),/Tags row 13/);
  book.removeWorksheet(sheet.id);
  assert.throws(()=>parseWorkbook(book,today),/Tags tab/);
  book.getWorksheet('Problems').getCell('E5').value=2;
  dest.replace(parseWorkbook(book,today));
  assert.equal(dest.tags.list().length,3);
  assert.equal(dest.tags.find('Difficulty','1600').name,'1600');
  assert.ok(!dest.tags.find('Pattern','Unused'));
  assert.deepEqual(dest.snapshot().problems,src.snapshot().problems);
  src.close();dest.close();
});
