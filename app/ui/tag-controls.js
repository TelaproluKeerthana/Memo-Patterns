'use strict';

function tagNames(kind) {
  return uniq(data.tags.filter(tag=>tag.kind===kind).map(tag=>tag.name));
}
function tagChip(kind,name) {
  const color=kind==='Pattern'?'blue':'purple';
  return `<span class="chip ${color}" title="${kind}">${esc(name)}</span>`;
}
function problemChips(p) {
  const difficulty=data.visibility.difficulty && p.difficulty?tagChip('Difficulty',p.difficulty):'';
  const patterns=data.visibility.patterns?tags(p).map(name=>tagChip('Pattern',name)).join(''):'';
  return difficulty+patterns;
}

const displayButton=document.getElementById('display-button');
const displayMenu=document.getElementById('display-menu');
function toggleDisplay(open){
  displayMenu.hidden=!open;
  displayButton.setAttribute('aria-expanded',String(open));
}
function updateDisplay(){
  const prefs=data.visibility;
  $('#tag-display').hidden=page==='tags'||page==='sketches';
  $('#show-patterns').checked=prefs.patterns;
  $('#show-difficulty').checked=prefs.difficulty;
  $('#display-icon').innerHTML=icon(prefs.patterns&&prefs.difficulty?'Eye':'EyeOff');
}
displayButton.onclick=()=>toggleDisplay(displayMenu.hidden);
document.addEventListener('pointerdown',event=>{
  if(!event.target.closest('#tag-display'))toggleDisplay(false);
});
document.addEventListener('focusin',event=>{
  if(!event.target.closest('#tag-display'))toggleDisplay(false);
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!displayMenu.hidden){
    toggleDisplay(false);
    displayButton.focus();
  }
});
displayMenu.onchange=async()=>{
  const values={difficulty:$('#show-difficulty').checked,patterns:$('#show-patterns').checked};
  try {
    data.visibility=await call('visibility',values);
    if(page==='library')renderList();
  }catch(e){error(e);}
  updateDisplay();
};
function tagUsage(kind,name) {
  return data.problems.filter(p=>kind==='Pattern'?tags(p).includes(name):p.difficulty===name).length;
}

function renderTags() {
  const screen=$('#screen');
  screen.innerHTML='<div class="tag-groups"></div>';
  for(const kind of ['Pattern','Difficulty']){
    const names=tagNames(kind);
    const multiple=kind==='Pattern';
    const panel=document.createElement('section');
    panel.className='panel tag-group';
    panel.dataset.kind=kind;
    panel.innerHTML=`
      <div class="heading">
        <div class="tag-title">
          <span class="tile ${multiple?'blue':'purple'}">${icon(multiple?'Shapes':'Gauge')}</span>
          <div><h2>${multiple?'Patterns':'Difficulty'} <span class="counter">${names.length}</span></h2>
          <div class="sub">${multiple?'Choose one or more per problem':'Choose one per problem'}</div></div>
        </div>
        <button class="outline small new-tag">${icon('Plus')} New tag</button>
      </div>`;
    panel.querySelector('.new-tag').onclick=()=>editTag(kind);
    if(!names.length){
      const examples=multiple?'Two pointers, Binary search or DP':'Easy, Medium, Hard or 1200';
      panel.insertAdjacentHTML('beforeend',`<div class="tag-empty">${icon('Tags')}<h3>No ${kind.toLowerCase()} tags yet</h3><p class="muted">Try ${examples}.</p></div>`);
    }
    const counts=new Map();
    for(const p of data.problems){
      for(const name of multiple?tags(p):[p.difficulty])counts.set(name,(counts.get(name)||0)+1);
    }
    for(const name of names){
      const count=counts.get(name)||0;
      const row=document.createElement('div');
      row.className='row';
      row.innerHTML=`
        <div class="tags grow">${tagChip(kind,name)}</div>
        <button class="usage small" ${count?'':'disabled'}>${count} problem${count===1?'':'s'}</button>
        <div class="actions">
          <button class="ghost rename-tag" title="Rename tag" aria-label="Rename ${esc(name)}">${icon('Pencil')}</button>
          <button class="ghost delete-tag" title="Delete tag" aria-label="Delete ${esc(name)}">${icon('Trash2')}</button>
        </div>`;
      row.querySelector('.usage').onclick=()=>{
        Object.assign(filters,{search:'',source:'',difficulty:'',pattern:'',status:'All statuses'});
        filters[kind.toLowerCase()]=name;
        navigate('library');
      };
      row.querySelector('.rename-tag').onclick=()=>editTag(kind,name);
      row.querySelector('.delete-tag').onclick=()=>deleteTag(kind,name);
      panel.append(row);
    }
    screen.firstElementChild.append(panel);
  }
}

function editTag(kind,previous=''){
  const label=kind.toLowerCase();
  const title=(previous?'Rename ':'New ')+label+' tag';
  const count=previous?tagUsage(kind,previous):0;
  const placeholder=kind==='Pattern'?'e.g. Sliding window':'e.g. Medium or 1200';
  dialog(title,`<form id="tag-editor">
    <div class="body">
      <label>Tag name<input name="tag" required maxlength="${kind==='Pattern'?32000:300}" autocomplete="off" placeholder="${placeholder}" value="${esc(previous)}"></label>
      <p class="muted">${count?'Renaming updates '+count+' saved problem'+(count===1?'':'s')+'.':'You can select this tag when adding or editing a problem.'}</p>
    </div>
    <footer>${closeBtn}<button type="submit" class="primary">${previous?'Save changes':'Create tag'}</button></footer>
  </form>`);
  const form=$('#tag-editor');
  const input=form.elements.tag;
  input.focus();input.select();
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('[type=submit]');
    if(button.disabled)return;
    button.disabled=true;
    try {
      const name=await call(previous?'renameTag':'createTag',{kind,previous,name:input.value});
      if(previous && filters[label]===previous)filters[label]=name;
      modal.close();
      await refresh();
      toast(previous?'Tag renamed.':'Tag created.');
    } catch(e){error(e);input.focus();}
    finally{button.disabled=false;}
  };
}
function deleteTag(kind,name) {
  const count=tagUsage(kind,name);
  dialog('Delete '+kind.toLowerCase()+' tag?',`<div class="body">
    <div class="tags">${tagChip(kind,name)}</div>
    <p class="note">${count?'This removes the tag from '+count+' problem'+(count===1?'':'s')+', including any archived ones. Your problems and review history will stay intact.':'This unused tag will be removed from your list.'}</p>
    </div>`,closeBtn+'<button type="button" class="danger" id="delete-tag">Delete tag</button>');
  $('#delete-tag').onclick=async e=>{
    const button=e.currentTarget;
    button.disabled=true;
    try {
      await call('deleteTag',{kind,name});
      modal.close();
      await refresh();
      toast('Tag deleted.');
    }catch(err){error(err);button.disabled=false;}
  };
  modal.querySelector('footer button').focus();
}

// Choices remain local to the form until the problem is saved. Existing tag
// spellings win over case or whitespace variations typed in the search box.
function attachTagPicker(root,kind,initial) {
  const multiple=kind==='Pattern';
  const key=multiple?'patterns':'difficulty';
  const norm=value=>value.trim().replace(/\s+/gu,' ').normalize('NFC').toLowerCase();
  const catalogue=tagNames(kind);
  let picked=[...initial], choices=[], highlighted=-1;
  let manual=initial.length>0;
  root.className='tag-picker';
  root.innerHTML=`<label for="pick-${key}">${multiple?'Patterns':'Difficulty'}</label>
    <input type="hidden" name="${key}">
    <div class="tag-field">
      <div class="tag-input">
        <div class="selected-tags"></div>
        <input type="text" id="pick-${key}" role="combobox" aria-autocomplete="list"
          aria-controls="options-${key}" aria-expanded="false" autocomplete="off" maxlength="${multiple?32000:300}">
      </div>
      <button type="button" class="picker-toggle" aria-label="Show ${key} tags">${icon('ChevronDown')}</button>
    </div>
    <div id="options-${key}" class="tag-options" role="listbox" aria-label="${kind} tags" hidden></div>`;
  const field=root.querySelector('.tag-field');
  const input=root.querySelector('[role=combobox]');
  const hidden=root.querySelector('[type=hidden]');
  const selected=root.querySelector('.selected-tags');
  const list=root.querySelector('.tag-options');
  const toggle=root.querySelector('.picker-toggle');
  function hide(){
    list.hidden=true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
    highlighted=-1;
  }
  function draw(){
    selected.replaceChildren();
    for(const name of picked) {
      const remove=document.createElement('button');
      remove.type='button';
      remove.className='chip '+(multiple?'blue':'purple');
      remove.setAttribute('aria-label','Remove '+name);
      remove.innerHTML='<span>'+esc(name)+'</span>'+icon('X');
      remove.onclick=()=>{
        manual=true;
        picked=picked.filter(item=>item!==name);
        draw();input.focus();show();
      };
      selected.append(remove);
    }
    const text=picked.join(', ');
    hidden.value=text.length>32000?picked.join(','):text;
    input.placeholder=picked.length?(multiple?'Add another':'Change'):'Choose or create';
  }
  function mark(index,scroll=false) {
    if(!choices.length)return;
    highlighted=(index+choices.length)%choices.length;
    [...list.children].forEach((el,i)=>el.setAttribute('aria-selected',String(i===highlighted)));
    const active=list.children[highlighted];
    input.setAttribute('aria-activedescendant',active.id);
    if(scroll)active.scrollIntoView({block:'nearest'});
  }
  function show(){
    const text=input.value.trim().replace(/\s+/gu,' ');
    const query=norm(text);
    const available=catalogue.filter(name=>!picked.includes(name)&&norm(name).includes(query));
    choices=available.map(name=>({name,create:false}));
    const exact=choices.findIndex(o=>norm(o.name)===query);
    if(exact>0)choices.unshift(choices.splice(exact,1)[0]);
    if(query && exact<0 && !picked.some(name=>norm(name)===query))choices.push({name:text,create:true});
    list.innerHTML=choices.map(({name,create},i)=>`
      <div role="option" id="${key}-opt-${i}" data-index="${i}">
        ${create?icon('Plus')+'<span>Create “'+esc(name)+'”</span>':tagChip(kind,name)}
      </div>`).join('');
    if(!choices.length)list.innerHTML='<div class="sub">'+(query?'Already selected':'Type to create a '+kind.toLowerCase()+' tag')+'</div>';
    list.hidden=false;
    input.setAttribute('aria-expanded','true');
    input.removeAttribute('aria-activedescendant');
    highlighted=-1;
    list.scrollTop=0;
    mark(0);
    // Prefer the side of the input with room inside the scrollable dialog.
    const bounds=modal.getBoundingClientRect(), box=field.getBoundingClientRect();
    const below=bounds.bottom-box.bottom-70;
    list.classList.toggle('above',below<155 && box.top-bounds.top>215);
  }
  function select(value){
    manual=true;
    for(const raw of multiple?value.split(','):[value]){
      const name=raw.trim().replace(/\s+/gu,' ');
      if(!name || picked.some(s=>norm(s)===norm(name)))continue;
      const existing=catalogue.find(s=>norm(s)===norm(name))||name;
      if(multiple)picked.push(existing);
      else picked=[existing];
    }
    input.value='';
    draw();
    hide();
  }
  if(!multiple)root.suggest=name=>{
    if(manual||input.value)return false;
    picked=name?[catalogue.find(s=>norm(s)===norm(name))||name]:[];
    draw();
    if(!list.hidden)show();
    return !!name;
  };
  root.commit=()=>{
    if(!input.value.trim())return;
    const query=norm(input.value);
    if(!catalogue.some(name=>norm(name)===query) && catalogue.some(name=>norm(name).includes(query))){
      input.focus();
      show();
      throw Error('Select a matching '+kind.toLowerCase()+' or choose Create to keep the name you typed.');
    }
    select(input.value);
  };
  input.onfocus=input.onclick=show;
  input.oninput=show;
  input.onkeydown=event=>{
    if(event.isComposing)return;
    const key=event.key;
    if(key==='Escape'&&!list.hidden){
      event.preventDefault();event.stopPropagation();
      input.value='';hide();
    }else if(key==='ArrowDown'||key==='ArrowUp'){
      event.preventDefault();
      if(list.hidden)show();
      else mark(highlighted+(key==='ArrowDown'?1:-1),true);
    }else if(key==='Enter' || (multiple && key===',')){
      event.preventDefault();
      if(!list.hidden && highlighted>=0 && key==='Enter')select(choices[highlighted].name);
      else if(input.value)select(input.value);
      else show();
    }else if(key==='Backspace'&&!input.value&&picked.length){
      manual=true;picked.pop();draw();show();
    }
  };
  list.onmousedown=toggle.onmousedown=e=>e.preventDefault();
  list.onmouseover=e=>{
    const option=e.target.closest('[data-index]');
    if(option)mark(Number(option.dataset.index));
  };
  list.onclick=e=>{
    const option=e.target.closest('[data-index]');
    if(option){select(choices[Number(option.dataset.index)].name);input.focus();}
  };
  toggle.onclick=()=>{
    if(list.hidden){input.focus();show();}
    else hide();
  };
  field.onclick=e=>{if(!e.target.closest('button,input')){input.focus();show();}};
  root.onfocusout=e=>{if(!root.contains(e.relatedTarget))hide();};
  draw();
}
