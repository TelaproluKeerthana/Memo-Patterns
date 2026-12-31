'use strict';

const { DatabaseSync } = require('node:sqlite');
const fs=require('node:fs');
const path=require('node:path');
const { randomUUID } = require('node:crypto');
const { TagCatalog } = require('./tags.cjs');
const Sketches=require('./sketches.cjs');
const {plan,applyPlan,undoPlan,undoableBatches,insertMove,moveTotals}=require('./reschedule.cjs');
const { localDay, isDay, add, advance, ratings, details, clean, sameProblem, dayState } = require('./schedule.cjs');

// Older releases insert whole rows into problems. Keep additional notes separate
// so an existing library remains usable when switching between builds.
const problemRows=`SELECT p.*, (EXISTS(SELECT 1 FROM insight_blocks WHERE problem=p.id)
  OR EXISTS(SELECT 1 FROM problem_sketches WHERE problem=p.id)) AS hasBlocks,
  COALESCE(n.approach,'') AS approach,
  COALESCE(n.complexity,'') AS complexity, COALESCE(n.recognition,'') AS recognition
  FROM problems p LEFT JOIN problem_notes n ON n.problem=p.id`;

class Store {
  constructor(file, clock = localDay) {
    this.clock = clock;
    this.file=file;
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000; PRAGMA journal_mode=DELETE;');
    this.db.exec([
      'CREATE TABLE IF NOT EXISTS problems (id TEXT PRIMARY KEY, title TEXT NOT NULL, source TEXT NOT NULL, due TEXT NOT NULL, interval INTEGER NOT NULL, solved TEXT NOT NULL, status TEXT NOT NULL, difficulty TEXT, patterns TEXT, insight TEXT, mistake TEXT, url TEXT, prompt TEXT) STRICT',
      'CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, problem TEXT NOT NULL REFERENCES problems(id), due TEXT NOT NULL, day TEXT NOT NULL, rating TEXT NOT NULL, interval INTEGER NOT NULL, next TEXT NOT NULL, note TEXT, UNIQUE(problem,day)) STRICT',
      'CREATE INDEX IF NOT EXISTS by_day ON reviews(day)',
      "CREATE TABLE IF NOT EXISTS reschedules (batch TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('skip','backlog')), span INTEGER NOT NULL CHECK(span IN (1,3,7)), problem TEXT NOT NULL REFERENCES problems(id), due TEXT NOT NULL, next TEXT NOT NULL, undone TEXT NOT NULL, PRIMARY KEY(batch,problem), UNIQUE(day,problem)) STRICT",
      'CREATE TABLE IF NOT EXISTS problem_notes (problem TEXT PRIMARY KEY REFERENCES problems(id) ON DELETE CASCADE, approach TEXT NOT NULL, complexity TEXT NOT NULL, recognition TEXT NOT NULL) STRICT',
      'CREATE TABLE IF NOT EXISTS insight_blocks (problem TEXT PRIMARY KEY REFERENCES problems(id) ON DELETE CASCADE, content TEXT NOT NULL) STRICT',
      'CREATE TABLE IF NOT EXISTS tag_visibility (id INTEGER PRIMARY KEY CHECK(id=1), difficulty INTEGER NOT NULL, patterns INTEGER NOT NULL) STRICT',
      'INSERT OR IGNORE INTO tag_visibility VALUES (1,1,1)',
      'CREATE TABLE IF NOT EXISTS activity (day TEXT PRIMARY KEY, fresh INTEGER NOT NULL, carry INTEGER NOT NULL, completed INTEGER NOT NULL, ids TEXT NOT NULL) STRICT'
    ].join(';'));
    this.tags=new TagCatalog(this);
    const migrate=!this.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sketches'");
    const legacy=migrate?this.all("SELECT problem FROM insight_blocks WHERE EXISTS (SELECT 1 FROM json_each(content) WHERE json_extract(value,'$.type')='sketch')"):[];
    if(legacy.length&&file!==':memory:')this.backupBefore('sketch upgrade');
    this.transaction(()=>{
      this.initAppearance();
      this.sketches=new Sketches(this);
      // Promote old inline drawings once, keeping the entire migration atomic.
      for(const {problem} of legacy)this.saveBlocks(problem,this.blocks(problem));
    });
  }
  close() { this.db.close(); }
  initAppearance(){
    // The original CHECK only allowed two themes. Preserve the saved choice
    // when replacing that constraint, including on an existing installation.
    const schema=this.one("SELECT sql FROM sqlite_master WHERE type='table' AND name='appearance'");
    if(schema?.sql.includes("'aqua'"))return;
    if(schema)this.db.exec('ALTER TABLE appearance RENAME TO previous_appearance');
    this.db.exec("CREATE TABLE appearance (id INTEGER PRIMARY KEY CHECK(id=1), theme TEXT NOT NULL CHECK(theme IN ('midnight','classic','aqua'))) STRICT");
    if(schema)this.db.exec('INSERT INTO appearance SELECT id,theme FROM previous_appearance; DROP TABLE previous_appearance');
    this.db.exec("INSERT OR IGNORE INTO appearance VALUES (1,'midnight')");
  }
  theme(){
    return this.one('SELECT theme FROM appearance WHERE id=1').theme;
  }
  setTheme(theme){
    if(!['classic','midnight','aqua'].includes(theme))throw Error('Choose Midnight, Classic or Tiger Aqua.');
    this.run('UPDATE appearance SET theme=? WHERE id=1',theme);
    return theme;
  }
  visibility(){
    const prefs=this.one('SELECT difficulty,patterns FROM tag_visibility WHERE id=1');
    return {difficulty:!!prefs.difficulty,patterns:!!prefs.patterns};
  }
  setVisibility({difficulty,patterns}){
    if(typeof difficulty!=='boolean'||typeof patterns!=='boolean')throw Error('Choose which tag types to show.');
    this.run('UPDATE tag_visibility SET difficulty=?,patterns=? WHERE id=1',Number(difficulty),Number(patterns));
    return this.visibility();
  }
  run(sql, ...args) { return this.db.prepare(sql).run(...args); }
  one(sql, ...args) { return this.db.prepare(sql).get(...args); }
  all(sql, ...args) { return this.db.prepare(sql).all(...args); }
  transaction(action) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      this.db.exec('COMMIT');
      return result;
    } catch(e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  problem(id) {
    const p = this.one(problemRows+' WHERE p.id=?', id);
    if (!p) throw Error('Problem no longer exists. Refresh and try again.');
    return p;
  }
  // Only today's workload can grow. Closed days are never inferred from a later grade.
  sync(today) {
    const last = this.one('SELECT * FROM activity ORDER BY day DESC LIMIT 1');
    if (!last && !this.one('SELECT id FROM problems LIMIT 1')) return;
    if (last && last.day > today) throw Error('This database has activity dated '+last.day+'. Check your computer date.');
    const due = this.all("SELECT id, due FROM problems WHERE status='Active' AND due<=? ORDER BY due,id",today);
    if (last && last.day < today) {
      this.run("UPDATE activity SET ids='' WHERE day=?",last.day);
      // While the app was closed, the active schedule did not change.
      let n=0;
      for(let day=add(last.day,1);day<today;day=add(day,1)) {
        while(n<due.length && due[n].due<day) n++;
        const carry=n;
        while(n<due.length && due[n].due===day) n++;
        this.run("INSERT INTO activity VALUES (?,?,?,0,'')",day,n-carry,carry);
      }
    }
    const a = last?.day===today ? last : {fresh:0,carry:0,ids:''};
    const ids = new Set(a.ids ? JSON.parse(a.ids) : []);
    for (const p of due) if (!ids.has(p.id)) {
      ids.add(p.id);
      if (p.due===today) a.fresh++; else a.carry++;
    }
    const completed=this.one('SELECT COUNT(*) AS n FROM reviews WHERE day=?',today).n;
    this.run('INSERT OR REPLACE INTO activity VALUES (?,?,?,?,?)',today,a.fresh,a.carry,completed,JSON.stringify([...ids]));
  }
  change(action) {
    const today=this.clock();
    return this.transaction(()=>{
      this.sync(today);
      const result=action(today);
      this.sync(today);
      return result;
    });
  }
  save(input) {
    const data=details(input);
    return this.change(today=>{
      const existing=input.id ? this.problem(input.id) : null;
      if (!input.allowDuplicate) {
        const match=this.all('SELECT id,title,source,url FROM problems').find(p=>p.id!==existing?.id && sameProblem(p,data));
        if (match) return {duplicate:match.id};
      }
      if(existing) {
        Object.assign(data,this.tags.resolve(data));
        this.run('UPDATE problems SET title=?,source=?,difficulty=?,patterns=?,insight=?,mistake=?,url=?,prompt=? WHERE id=?',
          data.title,data.source,data.difficulty,data.patterns,data.insight,data.mistake,data.url,data.prompt,existing.id);
        this.saveNotes(existing.id,data);
        if(input.blocks!==undefined)this.saveBlocks(existing.id,input.blocks);
        return {id:existing.id};
      }
      if(!isDay(input.solved) || input.solved>today) throw Error('Choose a valid first solve date no later than today.');
      const id=randomUUID();
      this.insertProblem({...data,blocks:input.blocks,id,due:add(input.solved,1),interval:1,solved:input.solved,status:'Active'});
      return {id};
    });
  }
  blocks(id,mode='plain'){
    const row=this.one('SELECT content FROM insight_blocks WHERE problem=?',id);
    return this.sketches.merge(id,row?JSON.parse(row.content):[],mode);
  }
  saveBlocks(id,blocks){
    const validated=this.sketches.split(id,blocks);
    if(!validated.length)this.run('DELETE FROM insight_blocks WHERE problem=?',id);
    else this.run('INSERT OR REPLACE INTO insight_blocks VALUES (?,?)',id,JSON.stringify(validated));
  }
  saveNotes(id,{approach='',complexity='',recognition=''}){
    this.run('INSERT OR REPLACE INTO problem_notes (problem,approach,complexity,recognition) VALUES (?,?,?,?)',
      id,approach,complexity,recognition);
  }
  insertProblem(p) {
    const {difficulty,patterns}=this.tags.resolve(p);
    this.run('INSERT INTO problems VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',p.id,p.title,p.source,p.due,p.interval,p.solved,p.status,difficulty,patterns,p.insight,p.mistake,p.url,p.prompt);
    if(p.approach||p.complexity||p.recognition)this.saveNotes(p.id,p);
    if(p.blocks!==undefined)this.saveBlocks(p.id,p.blocks);
  }
  insertReview(r) {
    this.run('INSERT INTO reviews VALUES (?,?,?,?,?,?,?,?)',r.id,r.problem,r.due,r.day,r.rating,r.interval,r.next,r.note);
  }
  archive(id, archived) {
    this.change(()=>{
      this.problem(id);
      this.run('UPDATE problems SET status=? WHERE id=?',archived?'Archived':'Active',id);
    });
  }
  previewSchedule(kind,span){
    return plan(this,this.clock(),kind,span);
  }
  reschedule(preview){ return applyPlan(this,preview); }
  undoSchedule(batch){ return undoPlan(this,batch); }
  grade(id,rating,note,expectedDay) {
    return this.change(day=>{
      if(day!==expectedDay) throw Error('The date changed. Reopen the review to see the new dates.');
      const p=this.problem(id);
      if(p.status!=='Active' || p.due>day) throw Error('This problem is not due for review.');
      const interval=advance(p.interval,rating);
      const r={id:randomUUID(),problem:id,due:p.due,day,rating,interval,next:add(day,interval),note:clean(note)};
      this.insertReview(r);
      this.run('UPDATE problems SET due=?,interval=? WHERE id=?',r.next,interval,id);
      return r;
    });
  }
  undo(id) {
    this.change(day=>{
      const r=this.one('SELECT * FROM reviews WHERE id=? AND day=?',id,day);
      if(!r) throw Error('Only reviews from today can be undone.');
      this.run('DELETE FROM reviews WHERE id=?',id);
      const prior=this.one('SELECT interval FROM reviews WHERE problem=? ORDER BY day DESC LIMIT 1',r.problem);
      this.run('UPDATE problems SET due=?,interval=? WHERE id=?',r.due,prior?.interval||1,r.problem);
    });
  }
  snapshot(forExport=false) {
    const today=this.clock();
    return this.transaction(()=>{
      this.sync(today);
      const problems=this.all(problemRows+' ORDER BY p.due,p.title COLLATE NOCASE,p.id');
      // Fetch large media only for an individual problem or a complete export.
      if(forExport)for(const p of problems){
        if(p.hasBlocks)p.blocks=this.blocks(p.id,'references');
        delete p.hasBlocks;
      }
      const reviews=this.all('SELECT * FROM reviews ORDER BY day DESC,rowid DESC');
      const reschedules=this.all('SELECT * FROM reschedules ORDER BY day DESC,batch,problem');
      const activity=this.all('SELECT * FROM activity WHERE day>=? ORDER BY day',forExport?'':add(today,-364));
      if(!forExport) {
        const totals=moveTotals(reschedules);
        for(const a of activity){
          Object.assign(a,totals.get(a.day));
          a.state=dayState(a,today);
        }
        for(const p of problems) p.options=ratings.map(rating=>({rating,next:add(today,advance(p.interval,rating))}));
      }
      const snapshot={today,problems,reviews,activity,reschedules,tags:this.tags.list(),sketches:this.sketches.list(forExport)};
      if(!forExport){
        snapshot.undoable=undoableBatches(reschedules,problems);
        snapshot.visibility=this.visibility();
        snapshot.theme=this.theme();
      }
      return snapshot;
    });
  }
  backup(path) { this.run('VACUUM INTO ?',path); }
  backupBefore(reason){
    const dir=path.join(path.dirname(this.file),'Backups');
    fs.mkdirSync(dir,{recursive:true});
    const stamp=new Date().toISOString().replace(/[:.]/g,'-');
    this.backup(path.join(dir,'Before '+reason+' '+stamp+'.sqlite'));
  }
  replace(data) {
    this.transaction(()=>{
      this.db.exec('DELETE FROM reviews; DELETE FROM reschedules; DELETE FROM problems; DELETE FROM sketches; DELETE FROM activity; DELETE FROM tags;');
      for(const sketch of data.sketches||[])this.sketches.save(sketch,sketch.updated);
      for(const tag of data.tags||[]) this.tags.register(tag.kind,tag.name);
      for(const p of data.problems) this.insertProblem(p);
      for(const r of [...data.reviews].reverse()) this.insertReview(r);
      for(const move of data.reschedules||[])insertMove(this,move);
      for(const a of data.activity) this.run('INSERT INTO activity VALUES (?,?,?,?,?)',a.day,a.fresh,a.carry,a.completed,a.ids);
      this.sync(this.clock());
    });
  }
}
module.exports = Store;
