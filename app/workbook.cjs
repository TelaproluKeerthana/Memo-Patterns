'use strict';
const Excel = require('exceljs');
const {validateBlock,pngSize}=require('./insights.cjs');
const {tagName,tagKey} = require('./tags.cjs');
const {add, advance, steps, ratings, isDay, clean, link} = require('./schedule.cjs');
const {actions,windows,moveTotals}=require('./reschedule.cjs');

const reflection={approach:'Approach',complexity:'Time and space complexity',recognition:'Pattern recognition'};
const sheets = {
  Problems: {
    id:'Problem ID',title:'Title',source:'Source',due:'Next due',interval:'Interval (days)',
    solved:'First solved',status:'Status',difficulty:'Difficulty',patterns:'Patterns',
    insight:'Key insight',mistake:'Mistake',url:'URL',prompt:'Prompt or reference'
  },
  Reviews: {
    id:'Review ID',problem:'Problem ID',due:'Due date',day:'Reviewed',rating:'Rating',
    interval:'New interval (days)',next:'Next due',note:'Review note'
  },
  Activity: {day:'Date',fresh:'Newly due',carry:'Carried over',completed:'Completed',ids:'Open day problem IDs'},
  Tags: {kind:'Type',name:'Tag name'}
};
const moveFields={batch:'Batch ID',day:'Action date',kind:'Action',span:'Window (days)',problem:'Problem ID',due:'Previous due',next:'Moved to',undone:'Undone on'};
const activityMoves={moved:'Moved',skipped:'Skipped day'};
const dates = new Set(['due','solved','day','next','undone']);
const numbers = new Set(['fresh','carry','completed','interval','span','moved']);
// Historic rows can lack an insight. Restoring keeps them intact until the next edit.
const optional = new Set(['difficulty','patterns','insight','mistake','url','prompt','note','ids','undone',...Object.keys(reflection)]);
const widths = {id:40,problem:40,title:34,source:22,patterns:32,insight:48,mistake:38,note:46,url:50,prompt:50,ids:44,interval:23};
const navy='FF20304B';
function cellDate(cell, day) {
  cell.value = new Date(day+'T00:00:00.000Z');
  cell.numFmt='yyyy-mm-dd';
}
function buildWorkbook(data) {
  const wb = new Excel.Workbook();
  wb.creator='MemoPatterns';
  const count=data.problems.reduce((n,p)=>n+(p.blocks?.length||0),0);
  const version=data.reschedules?.length?7:data.sketches?.length?6:count?5:4;
  const tabs=version===7?{...sheets,Reschedules:moveFields}:sheets;
  const totals=moveTotals(data.reschedules||[]);
  for (const [name,fields] of Object.entries(tabs)) {
    const sheet=wb.addWorksheet(name,{views:[{state:'frozen',xSplit:name==='Tags'?1:3,ySplit:7,showGridLines:false}]});
    sheet.getColumn(1).width=3;
    sheet.getCell('B2').value='MemoPatterns';
    sheet.getCell('B2').font={bold:true,color:{argb:navy},size:16};
    sheet.getCell('B3').value=name;
    sheet.getCell('B3').font={bold:true,color:{argb:'FF3264CD'}};
    sheet.getCell('B5').value='Export date';
    cellDate(sheet.getCell('C5'),data.today);
    sheet.getCell('D5').value='Format version';
    sheet.getCell('E5').value=version;
    let rows=data[name.toLowerCase()];
    const columns={...fields};
    if(name==='Problems')Object.assign(columns,reflection);
    // Keep large overdue queues below Excel's per-cell text limit.
    if(name==='Activity'){
      if(version===7){
        Object.assign(columns,activityMoves);
        rows=rows.map(a=>({...a,moved:totals.get(a.day)?.moved||0,skipped:totals.get(a.day)?.skipped?'Yes':'No'}));
      }
      const open=rows.at(-1);
      const ids=open?.ids?JSON.parse(open.ids):[];
      for(let i=300;i<ids.length;i+=300) columns['ids'+(1+i/300)]=fields.ids+' '+(1+i/300);
    }
    const keys=Object.keys(columns);
    sheet.getRow(7).height=22;
    keys.forEach((key,i)=>{
      sheet.getColumn(i+2).width=key==='name'||Object.hasOwn(reflection,key)?48:widths[key]||20;
      const c=sheet.getCell(7,i+2);
      c.value=columns[key]; c.font={bold:true,color:{argb:'FFFFFFFF'}};
      c.fill={type:'pattern',pattern:'solid',fgColor:{argb:navy}};
      c.alignment={vertical:'middle',horizontal:'center'};
    });
    rows.forEach((row,j)=>{
      keys.forEach((key,i)=>{
        const c=sheet.getCell(j+8,i+2);
        let v=row[key];
        if (key.startsWith('ids') && row.ids) {
          const start=(Number(key.slice(3)||1)-1)*300;
          v=JSON.parse(row.ids).slice(start,start+300).join(', ');
        }
        if (typeof v==='string' && v.length>32767) throw Error('Too many characters for Excel in '+name+' row '+(j+8)+'.');
        if (dates.has(key)&&v) cellDate(c,v);
        else if (key==='url' && v) {
          c.value={text:v,hyperlink:v}; c.font={color:{argb:'FF285CD1'},underline:true};
        } else c.value=v===''?null:v;
        if(j%2===0) c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF0F5FC'}};
        c.alignment={vertical:'middle',wrapText:['insight','mistake','note','prompt'].includes(key)||Object.hasOwn(reflection,key)};
      });
    });
    sheet.autoFilter={from:{row:7,column:2},to:{row:7+rows.length,column:1+keys.length}};
  }
  if(version===7){
    const problems=wb.getWorksheet('Problems');
    problems.getCell('H5').value=data.sketches?.length||0;
    problems.getCell('I5').value=data.reschedules.length;
    wb.getWorksheet('Reschedules').getColumn(2).width=42;
  }
  if(version>=5)writeInsights(wb,data.problems,count,data.sketches||[]);
  return wb;
}

// Images are visible in Excel. The lossless source and drawing strokes live
// beside each preview so an Excel save that recompresses pictures is harmless.
const insightHeaders=['Problem ID','Title','Position','Type','Language','Content','Source length'];
const linkedHeaders=[...insightHeaders.slice(0,6),'Source length or Sketch ID'];
const sketchHeaders=['Sketch ID','Title','Last edited (UTC)','Attached to','Links','Preview','Source length'];
function mediaSheet(wb,name,headers,widths){
  const sheet=wb.addWorksheet(name,{views:[{state:'frozen',xSplit:2,ySplit:1,showGridLines:false}]});
  sheet.addRow(headers);
  widths.forEach((width,index)=>sheet.getColumn(index+1).width=width);
  sheet.getRow(1).eachCell(c=>{
    c.fill={type:'pattern',pattern:'solid',fgColor:{argb:navy}};
    c.font={bold:true,color:{argb:'FFFFFFFF'}};
  });
  return sheet;
}
function writeMedia(wb,sheet,row,b){
  const {width,height}=pngSize(b.png);
  const scale=Math.min(1,500/width,360/height);
  row.height=Math.max(42,Math.ceil(height*scale*0.75)+10);
  const image=wb.addImage({buffer:Buffer.from(b.png,'base64'),extension:'png'});
  sheet.addImage(image,{tl:{col:5,row:row.number-1},ext:{width:width*scale,height:height*scale},editAs:'oneCell'});
  const payload=Buffer.from(JSON.stringify(b)).toString('base64');
  row.getCell(7).value=payload.length;
  for(let i=0;i<payload.length;i+=30000)row.getCell(8+i/30000).value=payload.slice(i,i+30000);
}
function writeInsights(wb,problems,count,sketches){
  const sheet=mediaSheet(wb,'Insights',sketches.length?linkedHeaders:insightHeaders,[42,36,12,14,16,84]);
  wb.getWorksheet('Problems').getCell('G5').value=count;
  const byId=new Map(sketches.map(s=>[s.id,{title:s.title,links:[]}]));
  for(const p of problems)for(const [index,b] of (p.blocks||[]).entries()){
    const row=sheet.addRow([p.id,p.title,index+1,b.type,b.language||'',b.text||'']);
    row.alignment={vertical:'top',wrapText:true};
    if(b.type==='code')row.getCell(6).font={name:'Consolas',size:10};
    if(b.sketchId){
      const sketch=byId.get(b.sketchId);
      sketch.links.push(p.title);
      row.getCell(6).value=sketch.title;
      row.getCell(7).value=b.sketchId;
      row.height=36;
    }else if(!b.png){
      row.height=Math.min(390,Math.max(36,16*b.text.split('\n').length+10));
    }else writeMedia(wb,sheet,row,b);
  }
  for(let i=7;i<=sheet.columnCount;i++)sheet.getColumn(i).hidden=true;
  if(!sketches.length)return;
  const gallery=mediaSheet(wb,'Sketches',sketchHeaders,[42,36,30,36,10,84]);
  wb.getWorksheet('Problems').getCell('H5').value=sketches.length;
  for(const s of sketches){
    const {links}=byId.get(s.id);
    const titles=links.slice(0,20).join('\n')+(links.length>20?'\n…':'');
    const row=gallery.addRow([s.id,s.title,new Date(s.updated).toISOString(),titles,links.length]);
    row.alignment={vertical:'top',wrapText:true};
    writeMedia(wb,gallery,row,s.drawing);
  }
  for(let i=7;i<=gallery.columnCount;i++)gallery.getColumn(i).hidden=true;
}
function readMedia(row,type){
  const length=value(row.getCell(7));
  if(!Number.isSafeInteger(length)||length<1||length>(row.cellCount-7)*30000)throw Error('Missing image data.');
  let payload='';
  for(let i=0;i<length;i+=30000)payload+=value(row.getCell(8+i/30000));
  if(payload.length!==length)throw Error('Incomplete image data.');
  const block=JSON.parse(Buffer.from(payload,'base64').toString('utf8'));
  if(block.type!==type)throw Error('Image type changed.');
  return validateBlock(block);
}
function readSketches(wb){
  const sheet=wb.getWorksheet('Sketches'),map=new Map();
  if(!sheet||sketchHeaders.some((label,i)=>sheet.getRow(1).getCell(i+1).value!==label))
    throw Error('The Sketches tab or its headings are missing.');
  sheet.eachRow((row,n)=>{
    if(n===1)return;
    try{
      const id=value(row.getCell(1)),title=clean(value(row.getCell(2)),300);
      const updated=Date.parse(value(row.getCell(3)));
      if(typeof id!=='string'||!/^[\w.-]{1,100}$/.test(id)||map.has(id))throw Error('Missing or duplicate Sketch ID.');
      if(!title||!Number.isSafeInteger(updated))throw Error('Invalid title or edit date.');
      map.set(id,{id,title,updated,drawing:readMedia(row,'sketch')});
    }catch(e){throw Error('Sketches row '+n+'. '+e.message);}
  });
  if(map.size!==value(wb.getWorksheet('Problems').getCell('H5')))throw Error('Missing entries on the Sketches tab.');
  return map;
}
function readInsights(wb,problems,sketches){
  const sheet=wb.getWorksheet('Insights');
  const count=value(wb.getWorksheet('Problems').getCell('G5'));
  const headers=sketches?linkedHeaders:insightHeaders;
  if(!sheet||headers.some((label,i)=>sheet.getRow(1).getCell(i+1).value!==label))
    throw Error('The Insights tab or its headings are missing.');
  const byId=new Map(problems.map(p=>[p.id,p]));
  let total=0;
  sheet.eachRow((row,n)=>{
    if(n===1)return;
    const cell=i=>value(row.getCell(i));
    try{
      const problem=byId.get(cell(1)),position=cell(3),type=cell(4);
      if(!problem||!Number.isSafeInteger(position)||position<1||position>count)throw Error('Invalid problem or block position.');
      if(!/[^\s\p{Cf}]/u.test(problem.insight))throw Error('A written key insight is required.');
      const blocks=problem.blocks??=[];
      if(blocks[position-1])throw Error('Duplicate block position.');
      if(type==='sketch'&&sketches){
        const sketchId=cell(7);
        if(!sketches.has(sketchId)||blocks.some(b=>b.sketchId===sketchId))throw Error('Unknown or duplicate sketch link.');
        blocks[position-1]={type,sketchId};
      }else if(type==='sketch'||type==='image')blocks[position-1]=readMedia(row,type);
      else blocks[position-1]=validateBlock({type,language:cell(5),text:cell(6)});
      total++;
    }catch(e){throw Error('Insights row '+n+'. '+e.message);}
  });
  if(total!==count||problems.some(p=>p.blocks&&p.blocks.length!==Object.keys(p.blocks).length))
    throw Error('Missing or misplaced entries on the Insights tab.');
}

function value(cell) {
  const v=cell.value;
  if (v==null) return '';
  if (v instanceof Date) return v.toISOString().slice(0,10);
  if (typeof v==='object') {
    if(v.hyperlink) return v.text;
    if(v.richText) return v.richText.map(chunk=>chunk.text).join('');
    throw Error('Use saved values only. Formulas and errors are not supported.');
  }
  return v;
}
function readRows(sheet,fields) {
  const name=sheet.name, indexes={};
  const overflow=[];
  if(name==='Activity')sheet.getRow(7).eachCell((cell,i)=>{
    const match=/^Open day problem IDs (\d+)$/.exec(String(value(cell)));
    if(match)overflow.push({index:i,order:Number(match[1])});
  });
  overflow.sort((a,b)=>a.order-b.order);
  for (const [key,label] of Object.entries(fields)) {
    sheet.getRow(7).eachCell((cell,index)=>{
      if(String(value(cell)).trim()!==label)return;
      if(indexes[key]) throw Error(name+' row 7, '+label+' appears twice.');
      indexes[key]=index;
    });
    if(!indexes[key])throw Error(name+' row 7, missing column '+label+'.');
  }
  const rows=[];
  sheet.eachRow((row,n)=>{
    if(n<=7 || !row.hasValues) return;
    const obj={};
    if(Object.values(indexes).every(i=>row.getCell(i).value==null || row.getCell(i).value===''))return;
    for(const [key,index] of Object.entries(indexes)){
      try {
        let v=value(row.getCell(index));
        if(v==='' && !optional.has(key))throw Error('Required value is missing.');
        if(dates.has(key)&&v!==''){
          if(!isDay(v))throw Error('Expected a valid calendar date.');
        }else if(numbers.has(key)){
          if(!Number.isSafeInteger(v) || v<0) throw Error('Expected a non-negative whole number.');
        }else{
          if(typeof v==='number' && ['source','title','difficulty','patterns','name'].includes(key))v=String(v);
          v=clean(v, ['source','title','difficulty'].includes(key)?300:key==='ids'?32767:32000);
          if(!v && !optional.has(key))throw Error('Required text is missing.');
        }
        if(key==='url')link(v);
        if((key==='id'||key==='problem'||key==='batch')&&!/^[\w.-]{1,100}$/.test(v))throw Error('Invalid ID.');
        if(key==='status' && !['Active','Archived'].includes(v))throw Error('Expected Active or Archived.');
        if(key==='rating' && !ratings.includes(v))throw Error('Unknown rating.');
        if(key==='interval' && !steps.includes(v))throw Error('Unknown interval.');
        if(key==='ids'&&overflow.length){
          v=[v,...overflow.map(col=>clean(value(row.getCell(col.index)),32767))].filter(Boolean).join(', ');
        }
        obj[key]=v;
      } catch(e) {throw Error(name+' row '+n+', '+fields[key]+'. '+e.message);}
    }
    Object.defineProperty(obj,'row',{value:n});
    rows.push(obj);
  });
  return rows;
}
// Replay schedule changes alongside grades. On the same date a previous
// batch can be undone before a new move or review of the same problem.
function scheduleEvents(reviews,moves,exported){
  const events=reviews.map(row=>({day:row.day,row,type:'grade'}));
  const batches=new Map(),seen=new Set();
  for(const row of moves){
    const msg='Reschedules row '+row.row+', ';
    const {batch,problem,kind,span,day,due,next,undone}=row;
    if(!actions.includes(kind)||!windows.includes(span))throw Error(msg+'invalid action or window.');
    if(day>exported||due>day||(kind==='backlog'&&due===day)||next<=day||next>add(day,span))
      throw Error(msg+'invalid move dates.');
    if(undone&&(undone<=day||undone>exported))throw Error(msg+'invalid undo date.');
    const key=day+'|'+problem;
    if(seen.has(key))throw Error(msg+'duplicate problem on this day.');
    seen.add(key);
    const signature=[kind,span,day,undone].join('|');
    if(batches.has(batch)&&batches.get(batch)!==signature)throw Error(msg+'inconsistent batch.');
    batches.set(batch,signature);
    events.push({day,row,type:'move'});
    if(undone)events.push({day:undone,row,type:'undo'});
  }
  return events.sort((a,b)=>a.day.localeCompare(b.day)||Number(b.type==='undo')-Number(a.type==='undo')||b.row.day.localeCompare(a.row.day));
}
function parseWorkbook(wb,today) {
  const p=wb.getWorksheet('Problems');
  if(!p || !wb.getWorksheet('Reviews'))throw Error('Select a MemoPatterns workbook with Problems and Reviews tabs.');
  const version=value(p.getCell('E5'));
  if(![1,2,3,4,5,6,7].includes(version))throw Error('Problems E5. Unsupported format version.');
  const exported=value(p.getCell('C5'));
  if(!isDay(exported) || exported>today)throw Error('Problems C5. Invalid or future export date.');
  if(version>=2 && !wb.getWorksheet('Activity'))throw Error('The Activity tab is missing.');
  if(version>=3 && !wb.getWorksheet('Tags'))throw Error('The Tags tab is missing.');
  const tags=version>=3?readRows(wb.getWorksheet('Tags'),sheets.Tags):[];
  const tagKeys=new Set();
  for(const tag of tags) {
    try {
      tag.name=tagName(tag.kind,tag.name);
      const key=tag.kind+':'+tagKey(tag.name);
      if(tagKeys.has(key))throw Error('Duplicate tag name.');
      tagKeys.add(key);
    } catch(e) {throw Error('Tags row '+tag.row+'. '+e.message);}
  }
  const problems=readRows(p,version>=4?{...sheets.Problems,...reflection}:sheets.Problems);
  const hasGallery=version===6||(version===7&&value(p.getCell('H5'))!==0);
  const sketches=hasGallery?readSketches(wb):null;
  if(version>=5)readInsights(wb,problems,sketches);
  const reviews=readRows(wb.getWorksheet('Reviews'),sheets.Reviews);
  const activity=version===1?[]:readRows(wb.getWorksheet('Activity'),version===7?{...sheets.Activity,...activityMoves}:sheets.Activity);
  if(version===7&&!wb.getWorksheet('Reschedules'))throw Error('The Reschedules tab is missing.');
  const reschedules=version===7?readRows(wb.getWorksheet('Reschedules'),moveFields):[];
  if(version===7&&reschedules.length!==value(p.getCell('I5')))throw Error('Missing rows on the Reschedules tab.');
  const totals=moveTotals(reschedules);
  const current=new Map(), reviewIds=new Set(), counts=new Map();
  for(const q of problems) {
    if(current.has(q.id))throw Error('Problems row '+q.row+', duplicate Problem ID.');
    if(q.solved>exported) throw Error('Problems row '+q.row+', First solved is after the export date.');
    current.set(q.id,{due:add(q.solved,1),interval:1});
  }
  for(const {row:r,type} of scheduleEvents(reviews,reschedules,exported)) {
    const q=current.get(r.problem);
    if(type!=='grade'){
      const msg='Reschedules row '+r.row+', ';
      if(!q)throw Error(msg+'unknown Problem ID.');
      if(q.due!==(type==='undo'?r.next:r.due))throw Error(msg+'due date conflicts with the schedule.');
      q.due=type==='undo'?r.due:r.next;
      continue;
    }
    const msg='Reviews row '+r.row+', ';
    if(reviewIds.has(r.id))throw Error(msg+'duplicate Review ID.');
    reviewIds.add(r.id);
    if(!q)throw Error(msg+'unknown Problem ID.');
    if(r.due!==q.due)throw Error(msg+'Due date '+r.due+' conflicts with the previous schedule ('+q.due+').');
    if(r.day<q.due || r.day>exported)throw Error(msg+'Reviewed date is outside the allowed range.');
    if(r.interval!==advance(q.interval,r.rating) || r.next!==add(r.day,r.interval))
      throw Error(msg+'New interval or Next due conflicts with the rating.');
    current.set(r.problem,{due:r.next,interval:r.interval});
    counts.set(r.day,(counts.get(r.day)||0)+1);
  }
  for(const q of problems) {
    const state=current.get(q.id);
    if(q.interval!==state.interval || q.due!==state.due)
      throw Error('Problems row '+q.row+', Next due or Interval conflicts with review history.');
  }
  activity.sort((a,b)=>a.day.localeCompare(b.day));
  if(reschedules.some(r=>!activity.length||r.day<activity[0].day))throw Error('Reschedules are missing activity dates.');
  let previous;
  for (const a of activity) {
    const msg='Activity row '+a.row+', ';
    if(a.day>exported || (previous && add(previous,1)!==a.day))throw Error(msg+'Date is duplicated, missing or in the future.');
    previous=a.day;
    if(version===7){
      const moves=totals.get(a.day);
      const movedFresh=moves?.movedFresh||0;
      if(a.moved!==(moves?.moved||0)||a.skipped!==(moves?.skipped?'Yes':'No')||
         a.completed+a.moved>a.fresh+a.carry||movedFresh>a.fresh||a.moved-movedFresh>a.carry)
        throw Error(msg+'moved reviews or skipped day conflict with Reschedules.');
    }
    if(a.completed!==(counts.get(a.day)||0) || a.completed>a.fresh+a.carry || a.fresh+a.carry>problems.length)
      throw Error(msg+'Completed or due counts conflict with the library.');
    if(a.day===exported) {
      const ids=a.ids?a.ids.split(',').map(x=>x.trim()):[];
      const unique=new Set(ids);
      const originalDue=new Map(reviews.filter(r=>r.day===a.day).map(r=>[r.problem,r.due]));
      for(const r of reschedules)if(r.day===a.day)originalDue.set(r.problem,r.due);
      const expected=problems.filter(q=>originalDue.has(q.id)||(q.status==='Active'&&q.due<=a.day));
      if(ids.length!==unique.size || ids.length!==a.fresh+a.carry || ids.some(id=>!current.has(id)) || expected.some(q=>!unique.has(q.id)))
        throw Error(msg+'Open day problem IDs conflict with the schedule.');
      const dates=ids.map(id=>originalDue.get(id)||current.get(id).due);
      if(dates.some(d=>d>a.day) || dates.filter(d=>d===a.day).length!==a.fresh)
        throw Error(msg+'Newly due and carried over counts conflict with the schedule.');
      a.ids=JSON.stringify(ids);
    }else if(a.ids)throw Error(msg+'Closed dates must have blank Open day problem IDs.');
  }
  if(version>=2 && problems.length && previous!==exported)throw Error('Activity is missing the export date.');
  if(version===1 && problems.length) {
    // Earlier workbooks did not record archives. Only resume tracking on the export day.
    const due=problems.filter(q=>q.status==='Active' && q.due<=exported);
    const seen=reviews.filter(r=>r.day===exported);
    const ids=[...due.map(q=>q.id),...seen.map(r=>r.problem)];
    const fresh=[...due,...seen].filter(p=>p.due===exported).length;
    activity.push({day:exported,fresh,carry:ids.length-fresh,completed:seen.length,ids:JSON.stringify(ids)});
  }
  return {today:exported,problems,reviews,activity,reschedules,tags,version,sketches:sketches?[...sketches.values()]:[]};
}
async function readWorkbook(path,today) {
  const wb=new Excel.Workbook();
  try {
    let data=await require('node:fs/promises').readFile(path);
    const zip=await require('jszip').loadAsync(data);
    const xml=await zip.file('xl/workbook.xml').async('string');
    // The original two-sheet sample uses an explicit SpreadsheetML namespace prefix.
    if(xml.includes('<x:workbook ')){
      for(const f of zip.file(/^xl\/.*\.xml$/)) {
        const source=await f.async('string');
        if(source.includes('xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'))
          zip.file(f.name,source.replace(/<(\/?)x:/g,'<$1').replace('xmlns:x=','xmlns=')
            .replace(/t="d"><v>(\d{4}-\d\d-\d\d)T00:00:00\.000Z<\/v>/g,'t="str"><v>$1</v>'));
      }
      data=await zip.generateAsync({type:'nodebuffer'});
    }
    await wb.xlsx.load(data,{ignoreNodes:['tableParts','drawing']});
  } catch (cause) {throw Error('Unable to read the Excel file. Use an unencrypted .xlsx backup.',{cause});}
  return parseWorkbook(wb,today);
}
module.exports={buildWorkbook,parseWorkbook,readWorkbook};
