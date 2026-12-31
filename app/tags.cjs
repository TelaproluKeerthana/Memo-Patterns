'use strict';

const {clean}=require('./schedule.cjs');

// The category is part of the identity. Keep the first spelling a user chose.
function tagName(kind, raw) {
  if(!['Pattern','Difficulty'].includes(kind)) throw Error('Choose Pattern or Difficulty.');
  const name=clean(raw,kind==='Difficulty'?300:32000).replace(/\s+/gu,' ');
  if(!name) throw Error('Enter a tag name.');
  if(kind==='Pattern' && name.includes(',')) throw Error('Enter one pattern at a time without commas.');
  return name;
}
const tagKey=name=>name.normalize('NFC').toLowerCase();

function patternList(text) {
  return (text||'').split(',').map(t=>t.trim()).filter(Boolean);
}
function formatPatterns(names) {
  // Legacy entries may use every available character without spaces after commas.
  const formatted=names.join(', ');
  return clean(formatted.length>32000?names.join(','):formatted);
}

class TagCatalog {
  constructor(store) {
    this.store=store;
    store.transaction(()=>{
      store.db.exec('CREATE TABLE IF NOT EXISTS tags (kind TEXT NOT NULL, key TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (kind,key)) STRICT');
      // The original columns remain readable by older versions. Import any
      // labels entered there, including those on archived problems.
      for(const row of this.assigned()) {
        const tags=this.resolve(row);
        if(tags.patterns!==row.patterns || tags.difficulty!==row.difficulty)
          this.updateProblem(row.id,tags);
      }
    });
  }
  assigned() {
    return this.store.all('SELECT id,difficulty,patterns FROM problems');
  }
  updateProblem(id,{difficulty,patterns}) {
    this.store.run('UPDATE problems SET difficulty=?,patterns=? WHERE id=?',difficulty,patterns,id);
  }
  list() {
    return this.store.all('SELECT kind,name FROM tags ORDER BY kind,key');
  }
  find(kind,name) {
    return this.store.one('SELECT name FROM tags WHERE kind=? AND key=?',kind,tagKey(name));
  }
  register(kind,raw,allowExisting=false) {
    const name=tagName(kind,raw);
    const match=this.find(kind,name);
    if(match && allowExisting)return match.name;
    if(match)throw Error('A '+kind.toLowerCase()+' tag named “'+match.name+'” already exists.');
    this.store.run('INSERT INTO tags VALUES (?,?,?)',kind,tagKey(name),name);
    return name;
  }
  resolve(row) {
    const difficulty=row.difficulty?this.register('Difficulty',row.difficulty,true):'';
    const names=patternList(row.patterns).map(s=>this.register('Pattern',s,true));
    const patterns=formatPatterns([...new Set(names)]);
    return {difficulty,patterns};
  }
  create(kind,name) {
    return this.store.transaction(()=>this.register(kind,name));
  }
  rename(kind,previous,raw) {
    return this.store.transaction(()=>{
      const name=tagName(kind,raw);
      this.replace(kind,previous,name);
      return name;
    });
  }
  remove(kind,name) {
    this.store.transaction(()=>this.replace(kind,name,''));
  }
  replace(kind,previous,next) {
    const name=tagName(kind,previous);
    if(this.find(kind,name)?.name!==name)throw Error('This tag has changed. Reopen Tags and try again.');
    this.store.run('DELETE FROM tags WHERE kind=? AND key=?',kind,tagKey(name));
    if(next)this.register(kind,next);
    // Match whole labels only. Editing "Tree" must never change "Segment tree".
    for(const row of this.assigned()) {
      if(kind==='Difficulty') {
        if(row.difficulty!==name)continue;
        row.difficulty=next;
      } else {
        const parts=patternList(row.patterns);
        if(!parts.includes(name))continue;
        row.patterns=formatPatterns(parts.map(t=>t===name?next:t).filter(Boolean));
      }
      this.updateProblem(row.id,row);
    }
  }
}
module.exports={TagCatalog,tagName,tagKey};
