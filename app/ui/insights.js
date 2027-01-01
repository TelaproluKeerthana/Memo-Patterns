'use strict';
const codeLanguages={plain:'Plain text',python:'Python',cpp:'C++',java:'Java',javascript:'JavaScript',typescript:'TypeScript',c:'C',csharp:'C#',go:'Go',rust:'Rust',kotlin:'Kotlin',sql:'SQL'};
const blockNames={code:'Code',image:'Image',sketch:'Sketch',text:'Text'};

function blockButton(symbol,title,caption=''){
  const button=document.createElement('button');
  button.type='button';
  button.title=title;
  button.setAttribute('aria-label',title);
  button.innerHTML=icon(symbol)+esc(caption);
  return button;
}

function codePreview(text,language){
  const pre=document.createElement('pre'),code=document.createElement('code');
  const grammar=Prism.languages[language];
  if(grammar)code.innerHTML=Prism.highlight(text,grammar,language);
  else code.textContent=text;
  pre.append(code);
  return pre;
}

function showImage(block){
  const viewer=document.createElement('dialog');
  viewer.className='image-viewer';
  viewer.setAttribute('aria-label','Enlarged '+blockNames[block.type].toLowerCase());
  const close=blockButton('X','Close image'),img=new Image();
  close.onclick=()=>viewer.close();
  img.src='data:image/png;base64,'+block.png;
  img.alt=blockNames[block.type];
  img.onclick=()=>img.classList.toggle('actual-size');
  viewer.onclose=()=>viewer.remove();
  viewer.append(close,img);document.body.append(viewer);viewer.showModal();
}

function imagePreview(block){
  const button=document.createElement('button');
  button.type='button';button.className='media-preview';
  button.setAttribute('aria-label','Enlarge '+blockNames[block.type].toLowerCase());
  button.innerHTML='<span>'+icon('Maximize2')+'</span>';
  const img=new Image();
  img.src='data:image/png;base64,'+block.png;
  img.alt=blockNames[block.type];
  button.append(img);
  button.onclick=()=>showImage(block);
  return button;
}

async function imageBlock(file){
  if(!/^image\/(png|jpeg|webp|gif|bmp)$/i.test(file.type))throw Error('Choose a PNG, JPEG, WebP, GIF or BMP image.');
  const bitmap=await createImageBitmap(file);
  try{
    const scale=Math.min(1,2560/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    return {type:'image',png:canvas.toDataURL('image/png').split(',')[1]};
  }finally{bitmap.close();}
}

function attachInsightEditor(f,initial=[]){
  const root=f.querySelector('#insight-editor');
  const list=root.querySelector('.insight-list');
  const picker=root.querySelector('[type=file]');
  const status=root.querySelector('.block-status');
  let pending=0,removed=null;
  function reorder(){
    for(const card of list.children){
      card.querySelector('.move-up').disabled=!card.previousElementSibling;
      card.querySelector('.move-down').disabled=!card.nextElementSibling;
    }
  }
  function createCard(block){
    const card=document.createElement('section');
    card.className='insight-block';
    card.dataset.kind=block.type;
    card.innerHTML='<div class="block-bar"><strong>'+blockNames[block.type]+'</strong><div class="block-actions"></div></div>';
    const bar=card.firstElementChild,actions=bar.lastElementChild;
    card.read=()=>block;
    if(block.type==='code'||block.type==='text'){
      const code=block.type==='code';
      const field=document.createElement('textarea');
      field.className=code?'code-input':'extra-text';
      field.spellcheck=!code;
      field.setAttribute('aria-label',code?'Code block':'Additional explanation');
      field.rows=code?5:2;
      field.placeholder=code?'Paste or write your code here':'Add another thought…';
      field.maxLength=32000;
      field.value=block.text;
      field.required=true;
      field.oninput=()=>field.setCustomValidity('');
      let language;
      if(code){
        language=document.createElement('select');
        language.setAttribute('aria-label','Code language');
        for(const [value,title] of Object.entries(codeLanguages))language.add(new Option(title,value));
        language.value=block.language;
        bar.insertBefore(language,actions);
        const preview=blockButton('Eye','Preview code','Preview');
        preview.setAttribute('aria-pressed','false');
        function refreshPreview(){
          if(!field.hidden)return;
          card.querySelector('pre')?.remove();
          card.append(codePreview(field.value,language.value));
        }
        preview.onclick=()=>{
          if(!field.value.trim()){field.focus();return;}
          field.hidden=!field.hidden;
          preview.setAttribute('aria-pressed',String(field.hidden));
          preview.setAttribute('aria-label',field.hidden?'Edit code':'Preview code');
          preview.title=preview.getAttribute('aria-label');
          preview.innerHTML=field.hidden?icon('Pencil')+'Edit':icon('Eye')+'Preview';
          if(field.hidden)refreshPreview();
          else{card.querySelector('pre')?.remove();field.focus();}
        };
        language.onchange=refreshPreview;
        actions.append(preview);
      }
      card.read=()=>{
        if(!field.value.trim()){
          field.setCustomValidity('Enter some text or remove this block.');
          field.reportValidity();
          return null;
        }
        return code?{type:'code',language:language.value,text:field.value}:{type:'text',text:field.value};
      };
      card.append(field);
    }else{
      card.append(imagePreview(block));
      if(block.type==='sketch'){
        const title=bar.querySelector('strong');
        title.textContent=block.title||'New sketch';
        title.title=title.textContent;
        if(block.sketchId){
          card.dataset.sketch=block.sketchId;
          const tag=document.createElement('span');
          tag.className='chip blue';
          tag.innerHTML=icon('Link2')+'Linked';
          tag.title='Edits apply everywhere this sketch is linked. Choose Make a copy in the editor for a separate version.';
          bar.insertBefore(tag,actions);
          if(!block.edited)card.read=()=>({type:'sketch',sketchId:block.sketchId});
        }
      }
      const caption=block.type==='image'?'Annotate':'Edit sketch';
      const edit=blockButton('Pencil',caption,caption);
      edit.onclick=()=>sketchEditor(block,updated=>{
        const replacement=createCard(updated);
        card.replaceWith(replacement);reorder();
        replacement.querySelector('.media-preview').focus({preventScroll:true});
      }).catch(error);
      actions.append(edit);
    }
    const up=blockButton('ArrowUp','Move block up'),down=blockButton('ArrowDown','Move block down'),remove=blockButton('Trash2','Remove block');
    if(block.sketchId){
      remove.title='Detach from this problem and keep in Sketches';
      remove.setAttribute('aria-label',remove.title);
    }
    up.className='move-up';down.className='move-down';remove.className='remove-block';
    up.onclick=()=>{card.previousElementSibling?.before(card);reorder();card.scrollIntoView({block:'nearest'});};
    down.onclick=()=>{card.nextElementSibling?.after(card);reorder();card.scrollIntoView({block:'nearest'});};
    remove.onclick=()=>{
      removed={card,next:card.nextElementSibling};
      card.remove();reorder();
      const undo=blockButton('Undo2','Undo removal','Undo');
      undo.onclick=()=>{
        list.insertBefore(removed.card,removed.next?.parentNode===list?removed.next:null);
        removed=null;status.replaceChildren();reorder();card.scrollIntoView({block:'nearest'});
      };
      status.replaceChildren(block.sketchId?'Sketch detached':blockNames[block.type]+' removed',undo);
      undo.focus();
    };
    actions.append(up,down,remove);
    return card;
  }
  function append(block){
    if(block.sketchId&&removed?.card.dataset.sketch===block.sketchId){
      removed=null;
      status.replaceChildren();
    }
    const card=createCard(block);
    list.append(card);reorder();
    card.scrollIntoView({block:'nearest'});
    card.querySelector('textarea,.media-preview').focus({preventScroll:true});
  }
  for(const block of initial)list.append(createCard(block));
  reorder();
  root.querySelector('[data-add=code]').onclick=()=>append({type:'code',language:'python',text:''});
  root.onkeydown=e=>{
    if((e.ctrlKey||(window.memo.isMac&&e.metaKey))&&e.shiftKey&&e.key.toLowerCase()==='k'){
      e.preventDefault();
      if(!e.repeat)root.querySelector('[data-add=code]').click();
    }
  };
  root.querySelector('[data-add=text]').onclick=()=>append({type:'text',text:''});
  root.querySelector('[data-add=sketch]').onclick=()=>sketchEditor(null,append).catch(error);
  root.querySelector('[data-add=saved]').onclick=()=>{
    const used=new Set([...list.querySelectorAll('[data-sketch]')].map(card=>card.dataset.sketch));
    pickSketch(used,append);
  };
  root.querySelector('[data-add=image]').onclick=()=>picker.click();
  async function insertFiles(files){
    pending++;
    root.setAttribute('aria-busy','true');
    try{
      for(const file of files){
        const block=await imageBlock(file);
        if(!f.isConnected||!modal.open)return;
        append(block);
      }
    }catch(e){
      if(f.isConnected&&modal.open)error(e);
    }finally{
      if(!--pending)root.removeAttribute('aria-busy');
    }
  }
  picker.onchange=()=>{
    const files=[...picker.files];
    picker.value='';
    if(files.length)insertFiles(files);
  };
  root.onpaste=e=>{
    const files=[...e.clipboardData.files].filter(file=>file.type.startsWith('image/'));
    if(files.length){e.preventDefault();insertFiles(files);}
  };
  root.ondragover=e=>{
    if(e.dataTransfer.types.includes('Files')){e.preventDefault();root.classList.add('dragging');}
  };
  root.ondragleave=e=>{if(!root.contains(e.relatedTarget))root.classList.remove('dragging');};
  root.ondrop=e=>{
    root.classList.remove('dragging');
    if(e.dataTransfer.files.length){e.preventDefault();insertFiles([...e.dataTransfer.files]);}
  };
  f.insightBlocks=()=>{
    if(pending)throw Error('An image is still loading. Please save again in a moment.');
    const blocks=[];
    for(const card of list.children){
      const block=card.read();
      if(!block)return null;
      blocks.push(block);
    }
    return blocks;
  };
}

function renderInsightBlocks(container,blocks){
  for(const block of blocks){
    if(block.type==='text'){
      const text=document.createElement('div');
      text.className='note';text.textContent=block.text;container.append(text);
    }else if(block.type==='code'){
      const section=document.createElement('div');
      section.className='insight-block';
      section.innerHTML='<div class="block-bar"><strong>'+esc(codeLanguages[block.language])+'</strong></div>';
      section.append(codePreview(block.text,block.language));
      const copy=blockButton('Copy','Copy code','Copy');
      copy.onclick=async()=>{
        try{
          await navigator.clipboard.writeText(block.text);
          copy.textContent='Copied';
          setTimeout(()=>{copy.innerHTML=icon('Copy')+'Copy';},1600);
        }catch{
          const selection=window.getSelection();
          selection.selectAllChildren(section.querySelector('code'));
          copy.textContent=window.memo.isMac?'Press Cmd+C':'Press Ctrl+C';
        }
      };
      section.firstElementChild.append(copy);
      container.append(section);
    }else container.append(imagePreview(block));
  }
}
