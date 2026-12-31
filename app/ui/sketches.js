'use strict';

const sketchFilter={query:'',status:'All'};
const copyName=name=>(name||'Untitled sketch').slice(0,290)+' (copy)';
const sketchSearch=placeholder=>`<div class="search">${icon('Search')}<input type="search" placeholder="${placeholder}" aria-label="${placeholder}"></div>`;

// Don't load full drawing data in the gallery. Only request previews for the
// visible cards, including when the list is shown over a problem draft.
function sketchThumbnails(grid){
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue;
      const img=entry.target;
      observer.unobserve(img);
      call('sketchPreview',{id:img.dataset.preview}).then(src=>{
        if(img.isConnected)img.src=src;
      }).catch(()=>{img.alt='Preview unavailable';});
    }
  },{rootMargin:'120px'});
  for(const img of grid.querySelectorAll('[data-preview]'))observer.observe(img);
  return observer;
}

function sketchGrid(root,pick,used=new Set()){
  const grid=root.querySelector('.sketch-grid');
  const input=root.querySelector('input[type=search]');
  const status=root.querySelector('select');
  const titles=new Map(data.problems.map(p=>[p.id,p.title]));
  let observer;
  if(!pick){
    input.value=sketchFilter.query;
    status.value=sketchFilter.status;
  }
  function draw(){
    observer?.disconnect();
    const query=input.value.trim().toLowerCase();
    if(!pick)Object.assign(sketchFilter,{query:input.value,status:status.value});
    const matches=data.sketches.filter(s=>
      (!status||status.value==='All'||(status.value==='Attached')===!!s.problemIds.length)&&
      (!query||s.title.toLowerCase().includes(query)||s.problemIds.some(id=>titles.get(id).toLowerCase().includes(query))));
    grid.replaceChildren();
    for(const s of matches){
      const count=s.problemIds.length;
      const card=document.createElement('article');
      card.className='sketch-card';
      card.dataset.sketch=s.id;
      const info=count===1?titles.get(s.problemIds[0]):count?count+' linked problems':'Unattached';
      const taken=used.has(s.id);
      card.innerHTML=`<button class="sketch-thumb" aria-label="${pick?'Attach':'Enlarge'} ${esc(s.title)}">
        <img data-preview="${esc(s.id)}" alt=""><span>${icon(pick?taken?'Check':'Plus':'Maximize2')}</span>
      </button><div class="sketch-info">
        <h3 title="${esc(s.title)}">${esc(s.title)}</h3>
        <div class="inline sub" title="${esc(s.problemIds.map(id=>titles.get(id)).join(', '))}">
        ${count?icon('Link2'):''}<span>${esc(taken?'Already attached':info)}</span></div>
      </div>`;
      const thumb=card.querySelector('button');
      card.querySelector('.sketch-info').onclick=()=>thumb.click();
      if(pick){
        thumb.disabled=taken;
        thumb.onclick=()=>pick(s);
      }else{
        thumb.onclick=()=>call('sketch',{id:s.id}).then(showImage).catch(error);
        const controls=document.createElement('div');
        controls.className='sketch-actions';
        const edit=blockButton('Pencil','Edit sketch','Edit');
        edit.onclick=()=>openSketch(s).catch(error);
        const link=blockButton('Link2','Attach or detach problems',count?'Manage links':'Attach');
        link.className='link';
        link.onclick=()=>manageLinks(s);
        const copy=blockButton('Copy','Make a copy');
        copy.onclick=()=>openSketch(s,true).catch(error);
        const remove=blockButton('Trash2','Delete sketch');
        remove.disabled=!!count;
        if(count)remove.title='Detach from all problems before deleting';
        remove.onclick=()=>confirmSketchDelete(s);
        controls.append(link,edit,copy,remove);
        card.append(controls);
      }
      grid.append(card);
    }
    if(!matches.length)grid.innerHTML=`<p class="muted">${data.sketches.length?'No matching sketches. Try another search or filter.':'No saved sketches yet. Use Draw new to create one here.'}</p>`;
    observer=sketchThumbnails(grid);
  }
  input.oninput=draw;
  if(status)status.onchange=draw;
  draw();
  return ()=>observer.disconnect();
}

function renderSketches(){
  const root=$('#screen');
  const unattached=data.sketches.filter(s=>!s.problemIds.length).length;
  if(!data.sketches.length){
    root.innerHTML=`<section class="panel sketch-empty"><div>${icon('PenLine')}</div>
      <h2>Start with a sketch</h2><p class="muted">Draw a tree, trace an array, or map out a solution. Sketches you draw inside a problem will appear here too.</p>
      <button class="outline" data-act="new-sketch">${icon('Plus')}New sketch</button></section>`;
    return;
  }
  root.innerHTML=`<div class="sketch-filters">${sketchSearch('Search sketches or linked problems')}
    <select aria-label="Filter sketches">
      <option value="All">All sketches (${data.sketches.length})</option>
      <option value="Attached">Attached (${data.sketches.length-unattached})</option>
      <option value="Unattached">Unattached (${unattached})</option>
    </select></div><div class="sketch-grid"></div>`;
  root.stopPreviews=sketchGrid(root);
}

async function openSketch(sketch,duplicate=false){
  const original=sketch?await call('sketch',{id:sketch.id}):null;
  if(duplicate){
    delete original.sketchId;
    original.title=copyName(original.title);
  }
  await sketchEditor(original,async(drawing,attach)=>{
    const title=drawing.title||sketch?.title||'Sketch '+(data.sketches.length+1);
    const id=await call('saveSketch',{id:drawing.sketchId,title,drawing});
    Object.assign(sketchFilter,{status:'All',query:''});
    await refresh();
    $('main').scrollTop=0;
    if(attach)manageLinks(data.sketches.find(s=>s.id===id),true);
    else toast(drawing.sketchId?'Sketch updated everywhere.':'Sketch saved.');
  },{standalone:true});
}

function pickSketch(used,append){
  const picker=document.createElement('dialog');
  picker.id='sketch-picker';
  picker.setAttribute('aria-label','Saved sketches');
  picker.innerHTML=`<div class="heading"><h2>Saved sketches</h2>
    <button class="ghost" aria-label="Close saved sketches">${icon('X')}</button></div>
    <div class="body"><p class="muted">Choose a sketch to link it to this problem. Edits will appear everywhere it’s linked.</p>
    ${sketchSearch('Search sketches or linked problems')}<div class="sketch-grid"></div></div>`;
  picker.querySelector('button').onclick=()=>picker.close();
  document.body.append(picker);
  picker.showModal();
  const stop=sketchGrid(picker,async s=>{
    if(picker.hasAttribute('aria-busy'))return;
    picker.setAttribute('aria-busy','true');
    try{
      const block=await call('sketch',{id:s.id});
      if(!picker.open)return;
      picker.close();
      append(block);
    }catch(e){
      picker.querySelector('p').textContent=e.message;
    }finally{picker.removeAttribute('aria-busy');}
  },used);
  picker.onclose=()=>{stop();picker.remove();};
  picker.querySelector('input').focus();
}

function manageLinks(s,justSaved=false){
  const selected=new Set(s.problemIds);
  const problems=[...data.problems].sort((a,b)=>Number(selected.has(b.id))-Number(selected.has(a.id))||a.title.localeCompare(b.title));
  dialog(justSaved?'Sketch saved · Attach to problems':'Attach to problems',`<div class="body">
    <div class="sketch-link-title">${icon('NotebookPen')}<h3>${esc(s.title)}</h3></div>
    ${problems.length?sketchSearch('Search by title or source'):''}
    <div class="sketch-targets"></div>
    <p class="sub">${problems.length?'Check to attach or uncheck to detach. Edits sync across all linked problems.':'Create your first problem with this sketch. You can also attach it later.'}</p>
    </div>`,`<button class="link archive" id="sketch-add">${icon('Plus')}Add problem</button>
    ${justSaved?'<button data-act="close">Attach later</button>':closeBtn}${problems.length?'<button class="primary" id="sketch-link-save">Save links</button>':''}`);
  const targets=modal.querySelector('.sketch-targets');
  const search=modal.querySelector('input[type=search]');
  const submit=$('#sketch-link-save');
  function updateCount(){
    submit.textContent='Save links ('+selected.size+')';
    submit.disabled=selected.size===s.problemIds.length&&s.problemIds.every(id=>selected.has(id));
    $('#sketch-add').disabled=!submit.disabled;
    $('#sketch-add').title=submit.disabled?'Create a new problem using this sketch':'Save link changes first';
  }
  function filter(){
    const q=search.value.trim().toLowerCase();
    targets.replaceChildren();
    for(const p of problems){
      if(!(p.title+' '+p.source).toLowerCase().includes(q))continue;
      const row=document.createElement('label');
      const eligible=/[^\s\p{Cf}]/u.test(p.insight||'');
      row.innerHTML=`<input type="checkbox" value="${esc(p.id)}"><span>${esc(p.title)}
        <span class="meta">${esc(p.source)}${p.status==='Archived'?' · Archived':''}${eligible?'':' · Add a written insight in Library first'}</span></span>`;
      const box=row.querySelector('input');
      box.checked=selected.has(p.id);
      box.disabled=!eligible&&!box.checked;
      box.onchange=()=>{
        if(box.checked)selected.add(p.id);else selected.delete(p.id);
        updateCount();
      };
      targets.append(row);
    }
    if(!targets.childElementCount)targets.textContent='No matching problems.';
  }
  if(search){
    search.oninput=filter;
    filter();updateCount();search.focus();
    submit.onclick=async()=>{
      submit.disabled=true;
      try{
        await call('linkSketch',{id:s.id,problemIds:[...selected]});
        modal.close();
        await refresh();
        toast(selected.size?'Linked to '+selected.size+' problem'+(selected.size===1?'':'s')+'.':'Sketch detached and kept in Sketches.');
      }catch(e){submit.disabled=false;error(e);}
    };
  }
  $('#sketch-add').onclick=async()=>{
    try{
      const block=await call('sketch',{id:s.id});
      if(modal.open&&targets.isConnected)form({blocks:[block]});
    }catch(e){error(e);}
  };
}

function confirmSketchDelete(s){
  dialog('Delete sketch?',`<div class="body"><p class="note">“${esc(s.title)}” will be permanently removed from Sketches.</p></div>`,
    closeBtn+'<button class="danger" id="delete-sketch">Delete sketch</button>');
  $('#delete-sketch').onclick=async()=>{
    try{
      await call('deleteSketch',{id:s.id});
      modal.close();
      await refresh();
      toast('Sketch deleted.');
    }catch(e){error(e);}
  };
}
