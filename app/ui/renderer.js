'use strict';

const $=selector=>document.querySelector(selector);
const modal=$('#modal');
const modKey=window.memo.isMac?'Cmd':'Ctrl';
if(window.memo.isMac){
  $('[data-act=settings]').title='Settings (Cmd+,)';
  $('[data-act=settings]').setAttribute('aria-keyshortcuts','Meta+,');
  $('[data-act=add]').title='Add problem (Cmd+N)';
}
let data, page='today', selected, timer, currentId, reviewDay, saving=false;
const filters={search:'',source:'',pattern:'',difficulty:'',status:'Active'};
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const icon=name=>`<svg aria-hidden="true"><use href="icons.svg#${name}"></use></svg>`;
const date=(d,full=false)=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',full?{timeZone:'UTC',weekday:'long',month:'long',day:'numeric',year:'numeric'}:{timeZone:'UTC',month:'short',day:'numeric',year:d.slice(0,4)!==data.today.slice(0,4)?'numeric':undefined});
const daysApart=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000;
const todayLocal=()=>new Date().toLocaleDateString('sv-SE');
const problem=id=>data.problems.find(p=>p.id===id);
const uniq=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b));
const tags=p=>p.patterns.split(',').map(t=>t.trim()).filter(Boolean);
const sources=()=>uniq(data.problems.map(p=>p.source));
const options=(list,chosen)=>list.map(t=>`<option ${chosen===t?'selected':''} value="${esc(t)}">${esc(t)}</option>`).join('');
const chip=(s,cls='neutral')=>`<span class="chip ${cls}">${esc(s)}</span>`;
const openLink=p=>p.url?`<button data-act="open" data-id="${esc(p.id)}" class="link small" title="${esc(p.url)}">Open problem ${icon('ArrowUpRight')}</button>`:'';
const due=p=>p.status==='Active'&&p.due<=data.today;
const reviewBtn=p=>`<button data-act="review" data-id="${esc(p.id)}" class="primary small">Review ${icon('ChevronRight')}</button>`;
const undoBtn=id=>`<button data-act="undo" data-id="${esc(id)}" class="link small">${icon('Undo2')} Undo</button>`;
const note=(title,body)=>body?`<div class="note"><b>${esc(title)}</b>${esc(body)}</div>`:'';
const closeBtn='<button type="button" data-act="close">Cancel</button>';
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));

function toast(text,action=''){
  clearTimeout(timer);
  const el=$('#toast');
  el.innerHTML=esc(text)+action;
  el.hidden=false;
  timer=setTimeout(()=>el.hidden=true,action?8500:4800);
}
function error(e) {
  const msg=e.message||String(e);
  if(modal.open){
    $('#alert').textContent=msg;
    $('#alert').scrollIntoView({block:'nearest'});
  }else toast(msg);
}
async function call(key,params){
  const result=await window.memo.call(key,params);
  if(result?.error)throw Error(result.error);
  return result;
}
async function refresh(){
  data=await call('load');
  selectTheme(data.theme);
  render();
}
function selectTheme(theme){
  document.documentElement.dataset.theme=theme;
  for(const input of document.querySelectorAll('#themes input'))input.checked=input.value===theme;
}
function settings(){
  const choices={midnight:'Midnight',classic:'Classic',aqua:'Tiger Aqua'};
  const themes=Object.entries(choices).map(([key,label])=>`
    <label class="theme-option" data-preview-theme="${key}">
      <span class="theme-preview" aria-hidden="true">
        <span class="preview-sidebar"></span><span class="preview-header"></span>
        <span class="preview-queue"><i></i><i></i><i></i></span>
      </span>
      <span class="theme-name"><input type="radio" name="theme" value="${key}" ${key===data.theme?'checked':''}>${label}</span>
    </label>`).join('');
  dialog('Settings',`<div class="body">
    <section aria-labelledby="appearance-title"><h3 id="appearance-title">Appearance</h3>
      <div id="themes" role="radiogroup" aria-label="Theme">${themes}</div>
    </section></div>`,
    '<span class="sub">Changes are saved on this device.</span><button class="primary" data-act="close">Done</button>');
  $('#themes input:checked').focus();
  $('#themes').onchange=async event=>{
    try{
      data.theme=await call('theme',{theme:event.target.value});
      selectTheme(data.theme);
    }catch(e){
      selectTheme(data.theme);
      error(e);
    }
  };
}
function navigate(next){
  page=next;
  toggleDisplay(false);
  $('main').scrollTop=0;
  render();
}
function render(){
  $('#screen').stopPreviews?.();
  delete $('#screen').stopPreviews;
  const today=page==='today';
  updateDisplay();
  const queue=data.problems.filter(due);
  $('#title').textContent={today:'Today',tags:'Tags',sketches:'Sketches',library:'Library'}[page];
  $('#subtitle').textContent={
    today:date(data.today,true),
    tags:'Manage the labels you use across your library.',
    sketches:'Draw an idea and attach it to problems whenever you’re ready.',
    library:data.problems.length+' saved problem'+(data.problems.length===1?'':'s')
  }[page];
  $('header [data-act=add]').className=page==='sketches'?'outline':'primary';
  $('header [data-act=new-sketch]').hidden=page!=='sketches';
  $('#badge').textContent=queue.length||'';
  $('nav [data-act=today]').dataset.number=Number(data.today.slice(-2));
  document.querySelectorAll('nav button').forEach(b=>{
    b.classList.toggle('active',b.dataset.act===page);
    if(b.dataset.act===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
  if(today)renderToday(queue);
  else if(page==='sketches')renderSketches();
  else if(page==='tags')renderTags();
  else renderLibrary();
}
function metric(label,n,tint,symbol){
  return `<div class="metric"><div class="tile ${tint}">${icon(symbol)}</div><div><span>${label}</span><b>${n}</b></div></div>`;
}
function reviewProgress(done,total){
  if(!total)return metric('Reviewed today',done,'green','CircleCheck');
  return `<div class="metric review-progress">
    <div class="tile green">${icon('CircleCheck')}</div>
    <div><span>Reviewed today</span><b>${done} <small>of ${total}</small></b></div>
    <progress value="${done}" max="${total}" aria-label="Reviews today" aria-valuetext="${done} of ${total} reviewed today"></progress>
  </div>`;
}
function empty(title,caption,button=''){
  return `<div class="empty"><img src="clear.svg" alt=""><h3>${esc(title)}</h3><p>${esc(caption)}</p>${button}</div>`;
}
function renderToday(queue){
  const overdue=queue.filter(p=>p.due<data.today).length;
  const completed=data.reviews.filter(r=>r.day===data.today);
  const next=data.problems.find(p=>p.status==='Active' && p.due>data.today);
  const a=data.activity.at(-1);
  const scheduled=a?a.fresh+a.carry-(a.moved||0):0;
  const archivedDue=scheduled-completed.length-queue.length;
  // Redistributing changes the workload. Skipping preserves the fraction actually reviewed.
  const skipped=a?.skipped?data.reschedules.filter(r=>r.day===data.today&&r.kind==='skip').length:0;
  const queueRow=p=>`<div class="row" data-id="${esc(p.id)}">
    <div class="grow"><h3>${esc(p.title)}</h3><div class="meta"><span>${esc(p.source)}</span><span>Due ${date(p.due)}</span></div></div>
    ${p.due===data.today?chip('Today','blue'):chip(daysApart(data.today,p.due)+'d overdue','orange')}
    <div class="actions">${openLink(p)}${reviewBtn(p)}</div>
  </div>`;
  let content=queue.map(queueRow).join('');
  if(!content){
    if(!data.problems.length)content=empty('Add your first problem','Save a problem you solved. Your first review is due the following day.');
    else if(a?.moved)content=`<div class="schedule-empty"><h3>${a.skipped?'Taking the day off':'No active reviews left'}</h3><p class="muted">${next?'Your next review is '+date(next.due,true)+'.':'You have no active reviews scheduled.'}</p></div>`;
    else content=empty(archivedDue?'No active reviews left':'You’re all caught up',next?'Your next review is '+date(next.due,true)+'.':'Add a problem or restore one from your library.');
  }
  $('#screen').innerHTML=`<div class="grid">${metric('Overdue',overdue,'orange','Clock3')}${metric('Due today',queue.length-overdue,'blue','CalendarDays')}${reviewProgress(completed.length,scheduled+skipped)}</div>
    <section class="panel">
    ${queueControls(queue.length,overdue)}
    ${scheduleNotices()}
    ${content}
    ${archivedDue>0?`<div class="row sub">${archivedDue} archived today still count toward today's goal.<button class="link small" data-act="archived">View archived</button></div>`:''}
    ${completed.length?`<details class="history"><summary>Completed today (${completed.length})</summary>${completed.map(r=>`<div class="row"><div class="grow"><h3>${esc(problem(r.problem).title)}</h3><div class="meta">${esc(r.rating)} · Next review ${date(r.next)}</div></div>${undoBtn(r.id)}</div>`).join('')}</details>`:''}
    </section>
    <section class="panel calendar"><div class="heading"><h2>Review consistency</h2><span class="sub">Last 365 days</span></div>
    <div class="totals">${[['consistent','Consistent days','good'],['missed','Missed days','bad'],['skipped','Skipped days','skip-total'],['rest','Rest days','']].map(([state,label,cls])=>`<span><b class="${cls}">${data.activity.filter(a=>a.state===state).length}</b>${label}</span>`).join('')}</div>
    <div id="map" aria-label="Review calendar"></div>
    <div class="legend"><span><i class="key blank"></i>Untracked</span><span><i class="key rest"></i>Rest</span><span><i class="key missed"></i>Missed</span><span><i class="key skipped"></i>Skipped</span><span><i class="key open"></i>In progress</span><span class="ramp">All done ${[1,2,3,4].map(n=>'<i class="key g'+n+'"></i>').join('')} More reviews</span></div>
    <div id="breakdown" aria-live="polite"></div></section>`;
  drawCalendar();
}
function drawCalendar(){
  const map=$('#map'), records=new Map(data.activity.map(a=>[a.day,a]));
  const start=Date.parse(data.today)-364*86400000, offset=(new Date(start).getUTCDay()+6)%7;
  function place(el,row,col){
    el.style.gridRow=row;el.style.gridColumn=col;map.append(el);
  }
  const label=(str,row,col)=>{
    const el=document.createElement('span');el.textContent=str;
    if(row===1)el.className='month';
    place(el,row,col);
  };
  ['Mon','','Wed','','Fri','','Sun'].forEach((s,i)=>{if(s)label(s,i+2,1);});
  const explain=day=>{
    const a=records.get(day);
    if(!a)return 'Tracking starts when you add your first problem.';
    const status={missed:'Missed',open:'In progress',consistent:'Consistent',rest:'Rest day',skipped:'Skipped'}[a.state];
    if(a.moved)return status+' · '+a.completed+' reviewed · '+a.moved+' moved · '+(a.fresh+a.carry-a.moved-a.completed)+' left';
    if(a.state==='rest')return 'Rest day · No reviews due';
    return status+' · '+a.completed+' of '+(a.fresh+a.carry)+' reviewed · '+a.carry+' carried over · '+a.fresh+' newly due · '+(a.fresh+a.carry-a.completed)+' left';
  };
  const detail=day=>$('#breakdown').innerHTML='<b>'+date(day,true)+'</b>'+explain(day);
  let last=-5;
  for(let i=0;i<365;i++){
    const d=new Date(start+i*86400000),day=d.toISOString().slice(0,10);
    const col=Math.floor((i+offset)/7)+2;
    if((d.getUTCDate()===1 || (i===0 && d.getUTCDate()<12)) && col-last>=4 && col<53){
      label(d.toLocaleDateString('en-US',{month:'short',timeZone:'UTC'}),1,col);
      last=col;
    }
    const a=records.get(day);
    const cell=document.createElement(a?'button':'span');
    let color=a?.state||'blank';
    if(color==='consistent')color='g'+(a.completed===1?1:a.completed<=3?2:a.completed<=5?3:4);
    cell.className='day '+color;
    if(a){
      cell.dataset.day=day;
      cell.setAttribute('aria-label',date(day,true)+'. '+explain(day));
      cell.title=cell.getAttribute('aria-label');
      cell.classList.toggle('selected',day===selected);
      cell.tabIndex=day===(selected||data.today)?0:-1;
      cell.onmouseenter=cell.onfocus=()=>detail(day);
      cell.onmouseleave=cell.onblur=()=>detail(selected||data.today);
      cell.onclick=()=>{
        selected=day;detail(day);
        map.querySelectorAll('button').forEach(b=>{b.classList.toggle('selected',b===cell);b.tabIndex=b===cell?0:-1;});
      };
      cell.onkeydown=e=>{
        const n={ArrowRight:7,ArrowLeft:-7,ArrowUp:-1,ArrowDown:1}[e.key];
        if(n){
          e.preventDefault();
          const dest=new Date(d.getTime()+n*86400000).toISOString().slice(0,10);
          map.querySelector('[data-day="'+dest+'"]')?.focus();
        }
      };
    }
    place(cell,(i+offset)%7+2,col);
  }
  detail(selected||data.today);
}
function renderLibrary(){
  const src=sources(), patterns=tagNames('Pattern'), difficulties=tagNames('Difficulty');
  if(!src.includes(filters.source))filters.source='';
  if(!patterns.includes(filters.pattern))filters.pattern='';
  if(!difficulties.includes(filters.difficulty))filters.difficulty='';
  $('#screen').innerHTML=`<div class="filters">
    <div class="search">${icon('Search')}<input aria-label="Search problems" placeholder="Search problems" value="${esc(filters.search)}" id="search" type="search"></div>
    <select aria-label="Source" id="source"><option value="">All sources</option>${options(src,filters.source)}</select>
    <select aria-label="Pattern" id="pattern"><option value="">All patterns</option>${options(patterns,filters.pattern)}</select>
    <select aria-label="Difficulty" id="difficulty"><option value="">All difficulties</option>${options(difficulties,filters.difficulty)}</select>
    <select aria-label="Status" id="status">${options(['Active','Archived','All statuses'],filters.status)}</select></div>
    <section id="list" class="panel"></section>`;
  Object.keys(filters).forEach(k=>$('#'+k).oninput=e=>{filters[k]=e.target.value;renderList();});
  renderList();
}
function renderList(){
  const items=data.problems.filter(p=>
    p.title.toLowerCase().includes(filters.search.toLowerCase().trim()) &&
    (!filters.source || filters.source===p.source) && (!filters.pattern || tags(p).includes(filters.pattern)) &&
    (!filters.difficulty || filters.difficulty===p.difficulty) &&
    (filters.status==='All statuses'||filters.status===p.status));
  $('#list').innerHTML=`<div class="heading"><h2>Problems <span class="counter">${items.length}</span></h2><div class="sub">By next review</div></div>`+
    (items.map(p=>`<div class="row" data-id="${esc(p.id)}"><div class="grow"><button class="name" data-act="info">${esc(p.title)}</button><div class="tags library-tags"><span class="sub">${esc(p.source)}</span>${problemChips(p)}</div></div>
    ${p.status==='Archived'?chip('Archived'):chip((due(p)?'Due ':'Next ')+date(p.due),p.due<data.today?'orange':p.due===data.today?'blue':'neutral')}
    <button class="link small" data-act="info">Details ${icon('ChevronRight')}</button></div>`).join('') ||
    (data.problems.length?empty('No matching problems','Try another search or filter.','<button class="outline" data-act="clear">Clear filters</button>'):empty('Your library is empty','Save a problem or restore an Excel backup.')));
}
function dialog(title,body,foot=''){
  toggleDisplay(false);
  $('#toast').hidden=true;
  modal.innerHTML=`<div class="heading"><h2 id="dialog-title">${esc(title)}</h2><button class="ghost" aria-label="Close" data-act="close">${icon('X')}</button></div><div id="alert" role="alert"></div>${body}${foot?'<footer>'+foot+'</footer>':''}`;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
}
function attachAutofill(f){
  const {url,title,source}=f.elements;
  const difficulty=f.querySelector('#difficulty-picker');
  const status=f.querySelector('#url-status');
  const manual=new Set([title,source].filter(input=>input.value));
  for(const input of [title,source])input.addEventListener('input',()=>{
    if(input.value.trim())manual.add(input);else manual.delete(input);
  });
  let revision=0;
  async function lookup(){
    const request=++revision;
    const value=url.value.trim();
    status.textContent='';
    $('#alert').textContent='';
    const result=value?await call('problemDetails',{url:value}):null;
    if(request!==revision||!f.isConnected||!modal.open)return;
    if(!manual.has(title))title.value=result?.title||'';
    if(!manual.has(source))source.value=result?.source||'';
    difficulty.suggest(result?.difficulty);
    if(!result)return;
    status.textContent=result.matched?'Matched in offline catalog':'Check suggested details';
  }
  url.oninput=event=>{
    if(event.inputType==='insertFromPaste'&&/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/|$)/i.test(url.value.trim()))
      url.value='https://'+url.value.trim();
    f.lookup=lookup().catch(error);
  };
}
function form(p={}){
  currentId=p.id;
  const field=(key,title,placeholder='',attrs='')=>`<label>${title}<input name="${key}" value="${esc(p[key])}" placeholder="${esc(placeholder)}" ${attrs}></label>`;
  const area=(key,title,ph)=>`<label>${title}<textarea name="${key}" maxlength="32000" placeholder="${ph}">${esc(p[key])}</textarea></label>`;
  dialog(p.id?'Edit problem':'Add problem',`<form id="problem-form"><div class="body">
    <label><span class="split">Problem link (optional)<span id="url-status" class="sub" role="status"></span></span>
      <input name="url" type="url" maxlength="32000" value="${esc(p.url)}" placeholder="Paste a link to fill in problem details" autocomplete="off"></label>
    ${field('title','Problem title','e.g. Two Sum','required maxlength="300"')}
    <div class="form-row">${field('source','Source','Website, book or class','list="sources" required maxlength="300"')}
      <label>First solved<input type="date" name="solved" max="${data.today}" min="1900-01-01" value="${p.solved||data.today}" ${p.id?'disabled':'required'}></label></div>
    <datalist id="sources">${options(sources())}</datalist>
    <div class="form-row tag-fields"><div id="difficulty-picker"></div><div id="pattern-picker"></div></div>
    <section class="insight-section" aria-label="Key insight">
      <label for="written-insight"><span>Key insight <span class="required-label">Written explanation required</span></span></label>
      <div id="insight-editor">
        <textarea id="written-insight" name="insight" required maxlength="32000" aria-describedby="insight-error" placeholder="What did you notice that made the solution click?">${esc(p.insight)}</textarea>
        <span id="insight-error" role="alert" hidden>Write a key insight before saving.</span>
        <div class="insight-list"></div>
        <div class="block-status" role="status"></div>
        <div class="insert-bar" role="group" aria-label="Add to key insight">
          <button type="button" data-add="sketch">${icon('PenLine')}Draw new</button>
          <button type="button" data-add="saved">${icon('NotebookPen')}Saved sketches</button>
          <button type="button" data-add="image" title="Choose an image or paste one with ${modKey}+V">${icon('Image')}Image</button>
          <button type="button" data-add="code" title="Insert code block (${modKey}+Shift+K)" aria-keyshortcuts="${window.memo.isMac?'Meta':'Control'}+Shift+K">${icon('CodeXml')}Code block</button>
          <button type="button" data-add="text">${icon('Type')}Text</button>
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden multiple>
        </div>
      </div>
    </section>
    <details><summary>Approach, complexity and other notes</summary>
    ${area('approach','Approach','How would you explain the solution step by step?')}
    ${field('complexity','Time and space complexity','e.g. O(n) time, O(1) extra space','maxlength="32000"')}
    ${area('recognition','Pattern recognition','What would help you spot this pattern next time?')}
    ${area('mistake','Mistake to watch for','Hidden until you reveal your notes')}
    ${area('prompt','Prompt or reference','Shown before you reveal your notes')}
    </details>
    </div><footer>${closeBtn}<button type="submit" class="primary">${p.id?'Save changes':'Save problem'}</button></footer></form>`);
  const f=$('#problem-form');
  attachTagPicker($('#difficulty-picker'),'Difficulty',p.difficulty?[p.difficulty]:[]);
  attachTagPicker($('#pattern-picker'),'Pattern',p.patterns?tags(p):[]);
  f.onsubmit=e=>{e.preventDefault();submit(false).catch(error);};
  attachAutofill(f);
  attachInsightEditor(f,p.blocks);
  const {url,title,insight}=f.elements;
  insight.oninvalid=()=>{
    insight.setAttribute('aria-invalid','true');
    $('#insight-error').hidden=false;
  };
  insight.oninput=()=>{
    if(!/[^\s\p{Cf}]/u.test(insight.value))return;
    insight.removeAttribute('aria-invalid');
    $('#insight-error').hidden=true;
  };
  (p.id?title:url).focus();
}
async function submit(allowDuplicate){
  if(saving)return;
  saving=true;
  try{
    const f=$('#problem-form');
    await f.lookup;
    if(!f.isConnected||!modal.open)return;
    const insight=f.elements.insight;
    if(!/[^\s\p{Cf}]/u.test(insight.value))insight.value='';
    if(!f.reportValidity())return;
    const blocks=f.insightBlocks();
    if(!blocks)return;
    f.querySelectorAll('.tag-picker').forEach(picker=>picker.commit());
    const payload={...Object.fromEntries(new FormData(f)),id:currentId,allowDuplicate,blocks};
    const result=await call('save',payload);
    if(result.duplicate){
      const match=problem(result.duplicate);
      $('#alert').innerHTML=`<b>${esc(match.title)}</b> from ${esc(match.source)} is already in your library.<br><button data-act="info" data-id="${esc(match.id)}">Open existing</button><button data-act="duplicate">Save separately</button>`;
      modal.scrollTop=0;return;
    }
    modal.close();await refresh();
    const saved=problem(result.id);
    toast(currentId?'Changes saved':saved.title+' saved. '+(due(saved)?'Ready to review.':'First review '+date(saved.due)+'.'));
  }finally{saving=false;}
}
function notes(p){
  const chips=problemChips(p);
  const rich=p.hasBlocks?'<div class="insight-list"></div>':'';
  const solution=note('Key insight',p.insight)+rich+note('Approach',p.approach)+note('Time and space complexity',p.complexity)+
    note('Pattern recognition',p.recognition)+note('Mistake to watch for',p.mistake);
  return `<div class="stack reveal">${chips?'<div class="tags">'+chips+'</div>':''}
    ${solution||(!chips?'<div class="muted">No solution notes saved.</div>':'')}</div>`;
}
function info(p){
  currentId=p.id;
  const history=data.reviews.filter(r=>r.problem===p.id);
  const archived=p.status==='Archived';
  dialog('Problem details',`<div class="body"><div><h3 class="reviewTitle">${esc(p.title)}</h3><div class="meta">${esc(p.source)}</div></div>
    <div class="split"><div class="muted">First solved ${date(p.solved)} · Due ${date(p.due)}</div>${openLink(p)}</div>
    ${note('Prompt or reference',p.prompt)}${notes(p)}
    ${scheduleHistory(p.id)}
    <h3>Review history (${history.length})</h3>
    ${history.map(r=>`<div class="history"><div class="split"><span>${date(r.day)} &nbsp; ${chip(r.rating,'blue')}</span><span class="muted">Next ${date(r.next)}</span>${r.day===data.today?undoBtn(r.id):''}</div><div class="note">${esc(r.note)}</div></div>`).join('')||'<p class="muted">No reviews yet.</p>'}</div>`,
    `<button class="archive" data-act="archive">${icon(archived?'ArchiveRestore':'Archive')}${archived?'Restore problem':'Archive'}</button>
    <button class="outline" data-act="edit">${icon('Pencil')} Edit</button>${due(p)?reviewBtn(p):''}`);
  if(p.hasBlocks)renderInsightBlocks(modal.querySelector('.insight-list'),p.blocks);
}
function review(p){
  currentId=p.id;reviewDay=data.today;
  dialog('Review problem',`<div class="body">
    <div><h3 class="reviewTitle">${esc(p.title)}</h3><div class="meta">${esc(p.source)} · Due ${date(p.due)}</div></div>
    ${note('Prompt or reference',p.prompt)}
    <div class="prompt stack"><h3>How would you solve it?</h3><p class="note">Recall the approach, edge cases and complexity before checking your notes.</p>${openLink(p)}</div>
    <button data-act="reveal" class="primary">${icon('Eye')} Reveal notes</button>
    <div class="stack" id="answer" hidden>${notes(p)}
      <label>Review note (optional)<textarea id="review-note" maxlength="32000" placeholder="What would you do differently?"></textarea></label>
      <h3>How did it go?</h3>
      <div class="ratings">${p.options.map((item,i)=>`<button class="${['red','orange','green'][i]}" data-act="grade" data-rating="${item.rating}">${item.rating}<span>${['Needed solution','Needed a hint','Independent'][i]}</span><span>Next ${date(item.next)}</span></button>`).join('')}</div>
    </div></div>`);
}
async function handle(b){
  const action=b.dataset.act;
  const id=b.closest('[data-id]')?.dataset.id||currentId;
  let p=problem(id);
  if(p?.hasBlocks&&['info','edit','reveal'].includes(action)){
    const blocks=await call('blocks',{id});
    if(!b.isConnected||(!modal.open&&modal.contains(b)))return;
    p={...p,blocks};
  }
  switch(action){
    case 'today':case 'library':case 'tags':case 'sketches':navigate(action);break;
    case 'new-sketch':await openSketch();break;
    case 'settings':settings();break;
    case 'skip':case 'backlog':previewDialog(action);break;
    case 'undoSchedule':
      await call('undoSchedule',{batch:b.dataset.batch});
      selected=null;await refresh();toast('Previous due dates restored.');break;
    case 'clear':case 'archived':Object.assign(filters,{search:'',source:'',pattern:'',difficulty:'',status:action==='archived'?'Archived':'Active'});navigate('library');break;
    case 'close':modal.close();break;
    case 'add':form();break;
    case 'edit':form(p);break;
    case 'duplicate':await submit(true);break;
    case 'info':info(p);break;
    case 'open':await call('open',{id});break;
    case 'show':await call('show');break;
    case 'review':review(p);break;
    case 'reveal':{
      b.hidden=true;
      const answer=$('#answer');
      if(p.hasBlocks)renderInsightBlocks(answer.querySelector('.insight-list'),p.blocks);
      answer.hidden=false;
      answer.scrollIntoView({block:'start'});
      const reviewNote=$('#review-note');
      if(reviewNote.getBoundingClientRect().bottom<=modal.getBoundingClientRect().bottom)reviewNote.focus({preventScroll:true});
      break;
    }
    case 'grade':{
      const r=await call('grade',{id,rating:b.dataset.rating,note:$('#review-note').value,today:reviewDay});
      modal.close();await refresh();toast('Reviewed. Next review '+date(r.next)+'.',undoBtn(r.id));break;
    }
    case 'undo':await call('undo',{id});modal.close();await refresh();toast('Review undone.');break;
    case 'archive':await call('archive',{id,archived:p.status==='Active'});modal.close();await refresh();toast(p.status==='Active'?'Problem archived.':'Problem restored.');break;
    case 'export':case 'restore':{
      const result=await call(action);
      if(result){
        if(action==='restore'){selected=null;page='today';}
        await refresh();toast(result.message);
      }
      break;
    }
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');
  if(b&&!b.disabled){b.disabled=true;handle(b).catch(error).finally(()=>b.disabled=false);}
});
window.addEventListener('keydown',event=>{
  if(!(event.ctrlKey||(window.memo.isMac&&event.metaKey)))return;
  if(event.key===','&&data&&!$('dialog[open]')){
    event.preventDefault();
    settings();
  }
  if(event.key.toLowerCase()==='n'&&!$('dialog[open]')){
    event.preventDefault();
    form();
  }
});
function checkDay(){
  if(data&&data.today!==todayLocal()){
    selected=null;
    refresh().then(()=>{
      if(!modal.open)return;
      const form=$('#problem-form');
      if(form)form.elements.solved.max=data.today;
      if($('#answer')){
        const p=problem(currentId);
        reviewDay=data.today;
        modal.querySelectorAll('[data-rating]').forEach((btn,i)=>{
          btn.lastElementChild.textContent='Next '+date(p.options[i].next);
        });
      }
    }).catch(error);
  }
}
window.addEventListener('focus',checkDay);
setInterval(checkDay,1000);
refresh().catch(error);
