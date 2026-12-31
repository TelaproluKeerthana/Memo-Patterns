'use strict';
const {randomUUID}=require('node:crypto');
const {clean}=require('./schedule.cjs');
const {validateBlock}=require('./insights.cjs');

// Positions count all blocks, including text, code and images. A problem owns
// its order, while the sketch owns the drawing and can outlive every link.
class Sketches {
  constructor(store){
    this.store=store;
    store.db.exec(
      'CREATE TABLE IF NOT EXISTS sketches (id TEXT PRIMARY KEY, title TEXT NOT NULL, updated INTEGER NOT NULL, content TEXT NOT NULL) STRICT;'+
      'CREATE TABLE IF NOT EXISTS problem_sketches (problem TEXT NOT NULL REFERENCES problems(id) ON DELETE CASCADE, sketch TEXT NOT NULL REFERENCES sketches(id), position INTEGER NOT NULL CHECK(position>=0), PRIMARY KEY(problem,sketch)) STRICT;'+
      'CREATE INDEX IF NOT EXISTS by_sketch ON problem_sketches(sketch);'
    );
  }
  list(forExport){
    const rows=this.store.all('SELECT id,title,updated'+(forExport?',content':'')+' FROM sketches ORDER BY updated DESC,id');
    if(forExport)return rows.map(({content,...row})=>({...row,drawing:JSON.parse(content)}));
    const byId=new Map(rows.map(row=>[row.id,Object.assign(row,{problemIds:[]})]));
    for(const link of this.store.all('SELECT problem,sketch FROM problem_sketches ORDER BY problem'))
      byId.get(link.sketch).problemIds.push(link.problem);
    return rows;
  }
  require(id){
    const row=this.store.one('SELECT id,title FROM sketches WHERE id=?',id);
    if(!row)throw Error('Sketch no longer exists.');
    return row;
  }
  get(id){
    const row=this.store.one('SELECT title,content FROM sketches WHERE id=?',id);
    if(!row)throw Error('Sketch no longer exists.');
    return {...JSON.parse(row.content),sketchId:id,title:row.title};
  }
  save({id,title,drawing},restoreTime){
    const name=clean(title,300)||'Untitled sketch';
    if(drawing?.type!=='sketch')throw Error('Expected a drawing.');
    const content=JSON.stringify(validateBlock(drawing));
    if(id&&restoreTime===undefined){
      this.require(id);
      this.store.run('UPDATE sketches SET title=?,content=?,updated=? WHERE id=?',name,content,Date.now(),id);
    }else{
      id??=randomUUID();
      this.store.run('INSERT INTO sketches VALUES (?,?,?,?)',id,name,restoreTime??Date.now(),content);
    }
    return id;
  }
  remove(id){
    this.require(id);
    if(this.store.one('SELECT 1 FROM problem_sketches WHERE sketch=?',id))throw Error('Detach this sketch from its problems before deleting it.');
    this.store.run('DELETE FROM sketches WHERE id=?',id);
  }
  setProblems(id,problemIds){
    const db=this.store;
    return db.transaction(()=>{
      this.require(id);
      if(!Array.isArray(problemIds))throw Error('Select problems to attach.');
      const targets=new Set(problemIds);
      for(const {problem,position} of db.all('SELECT problem,position FROM problem_sketches WHERE sketch=?',id)){
        if(targets.delete(problem))continue;
        db.run('DELETE FROM problem_sketches WHERE sketch=? AND problem=?',id,problem);
        db.run('UPDATE problem_sketches SET position=position-1 WHERE problem=? AND position>?',problem,position);
      }
      for(const problem of targets){
        if(!/[^\s\p{Cf}]/u.test(db.problem(problem).insight||''))throw Error('Write a key insight on the problem before attaching a sketch.');
        const position=db.one('SELECT (SELECT count(*) FROM problem_sketches WHERE problem=?) + COALESCE((SELECT json_array_length(content) FROM insight_blocks WHERE problem=?),0) AS n',problem,problem).n;
        db.run('INSERT INTO problem_sketches VALUES (?,?,?)',problem,id,position);
      }
    });
  }
  merge(problem,blocks,mode){
    const columns=mode==='references'?'':' ,s.content,s.title';
    const links=this.store.all('SELECT l.position,l.sketch'+columns+' FROM problem_sketches l JOIN sketches s ON l.sketch=s.id WHERE l.problem=? ORDER BY l.position',problem);
    for(const link of links){
      const block=mode==='references'?{type:'sketch'}:JSON.parse(link.content);
      if(mode!=='plain')block.sketchId=link.sketch;
      if(mode==='editor')block.title=link.title;
      blocks.splice(link.position,0,block);
    }
    return blocks;
  }
  // Runs inside the problem save transaction. Only an explicit edit may
  // update a shared drawing. Merely reordering blocks keeps the original.
  split(problem,blocks){
    if(!Array.isArray(blocks))throw Error('Invalid key insight blocks.');
    this.store.run('DELETE FROM problem_sketches WHERE problem=?',problem);
    const other=[],seen=new Set();
    let number=0;
    for(const [position,block] of blocks.entries()){
      if(block?.type!=='sketch'){other.push(validateBlock(block));continue;}
      number++;
      let id=block.sketchId;
      if(id!==undefined){
        if(seen.has(id))throw Error('This sketch is already attached to this problem.');
        this.require(id);
        if(block.edited===true)this.save({id,title:block.title,drawing:block});
      }else{
        const title=block.title||this.store.problem(problem).title.slice(0,280)+' · Sketch '+number;
        id=this.save({title,drawing:block});
      }
      seen.add(id);
      this.store.run('INSERT INTO problem_sketches VALUES (?,?,?)',problem,id,position);
    }
    return other;
  }
}
module.exports=Sketches;
