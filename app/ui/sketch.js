'use strict';

// A separate transparent ink layer lets the eraser preserve a pasted image.
function drawStroke(ctx,s){
  const p=s.points,[x,y]=p,u=p.at(-2),v=p.at(-1);
  ctx.save();
  ctx.lineCap='round';
  ctx.lineJoin='round';
  ctx.strokeStyle=ctx.fillStyle=s.color;
  ctx.lineWidth=s.size;
  ctx.beginPath();
  switch(s.tool){
    case 'label':
      ctx.font='600 '+Math.round(18+s.size*1.6)+'px Segoe UI, sans-serif';
      ctx.textBaseline='middle';
      ctx.fillText(s.text,x,y);
      break;
    case 'rect':ctx.rect(x,y,u-x,v-y);break;
    case 'ellipse':ctx.ellipse((x+u)/2,(y+v)/2,Math.abs(u-x)/2,Math.abs(v-y)/2,0,0,2*Math.PI);break;
    case 'line':case 'arrow':{
      ctx.moveTo(x,y);ctx.lineTo(u,v);
      if(s.tool==='arrow'){
        const angle=Math.atan2(v-y,u-x);
        const length=Math.min(Math.hypot(v-y,u-x)*0.5,11+2.5*s.size);
        for(const delta of [-0.5,0.5]){
          ctx.moveTo(u,v);
          ctx.lineTo(u-length*Math.cos(angle+delta),v-length*Math.sin(angle+delta));
        }
      }
      break;
    }
    default:
      if(s.tool==='eraser')ctx.globalCompositeOperation='destination-out';
      ctx.moveTo(x,y);
      if(p.length===2)ctx.lineTo(x+0.01,y);
      for(let i=2;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);
  }
  ctx.stroke();
  ctx.restore();
}

async function sketchEditor(original,save,{standalone=false}={}){
  if($('#sketch-editor[open]'))return;
  const source=original?.type==='image'?original.png:original?.background;
  let background;
  if(source){
    background=new Image();
    background.src='data:image/png;base64,'+source;
    await background.decode();
    if((!standalone&&!modal.open)||$('#sketch-editor[open]'))return;
  }
  const tools=[
    ['pen','PenLine','Pen'],['line','Minus','Line'],['arrow','MoveUpRight','Arrow'],
    ['rect','Square','Rectangle'],['ellipse','Circle','Ellipse'],['label','Type','Text'],
    ['eraser','Eraser','Eraser']
  ];
  const colors={'Navy':'#18283e','Blue':'#265ada','Teal':'#008264','Red':'#d34340','Violet':'#8846c0','White':'#ffffff'};
  const dialog=document.createElement('dialog');
  dialog.id='sketch-editor';
  dialog.setAttribute('aria-labelledby','sketch-title');
  const linked=original?.sketchId&&data.sketches.find(s=>s.id===original.sketchId);
  const count=linked?.problemIds.length;
  const heading=original?.type==='image'?'Annotate image':original&&(!standalone||linked)?'Edit sketch':'New sketch';
  const submitLabel=standalone?'Save sketch':original?'Apply changes':'Insert sketch';
  dialog.innerHTML='<div class="heading"><h2 id="sketch-title">'+heading+'</h2>'+
    '<input class="sketch-name" aria-label="Sketch name" maxlength="300" placeholder="Sketch name (optional)" value="'+esc(original?.title)+'">'+
    (count?'<span class="chip blue shared-count">'+icon('Link2')+count+' linked problem'+(count===1?'':'s')+'</span>':'')+
    (linked?'<label class="copy-sketch"><input type="checkbox">Make a copy</label>':'')+
    '<button class="ghost" aria-label="Close sketch" data-cancel>'+icon('X')+'</button></div>'+
    '<div class="draw-controls"><div class="draw-tools" role="group" aria-label="Drawing tools">'+
    tools.map(([key,symbol,title])=>'<button data-tool="'+key+'" aria-label="'+title+'" title="'+title+'">'+icon(symbol)+'</button>').join('')+
    '</div><div class="swatches" role="group" aria-label="Ink color"></div>'+
    '<label>Width<select aria-label="Stroke width"><option value="2">Fine</option><option value="4" selected>Medium</option><option value="8">Thick</option></select></label>'+
    '<div class="draw-tools"><button data-undo title="Undo ('+(window.memo.isMac?'Cmd':'Ctrl')+'+Z)" aria-label="Undo stroke">'+icon('Undo2')+'</button>'+
    '<button data-redo title="Redo ('+(window.memo.isMac?'Cmd+Shift+Z':'Ctrl+Y')+')" aria-label="Redo stroke">'+icon('Redo2')+'</button></div></div>'+
    '<div class="label-strip" hidden><input maxlength="120" aria-label="Drawing text" placeholder="Type a label, then click where it belongs"></div>'+
    '<div class="draw-area"><div class="paper"><canvas aria-label="Drawing canvas"></canvas></div></div>'+
    '<footer><span class="sub" role="status"></span><button data-cancel>Cancel</button>'+
    (standalone&&!linked?'<button class="outline" data-attach>Save &amp; attach</button>':'')+
    '<button class="primary" data-insert>'+submitLabel+'</button></footer>';
  const find=selector=>dialog.querySelector(selector);
  const canvas=find('canvas'),ctx=canvas.getContext('2d'),label=find('.label-strip input');
  const name=find('.sketch-name'),copy=find('.copy-sketch input');
  let busy=false;
  canvas.width=background?.naturalWidth||1200;
  canvas.height=background?.naturalHeight||664;
  if(background)find('.paper').prepend(background);
  const strokes=[...(original?.strokes||[])],redo=[];
  let tool='pen',color=colors.Navy,active=null,pointer=null,frame;
  function paint(){
    ctx.clearRect(0,0,canvas.width,canvas.height);
    for(const s of strokes)drawStroke(ctx,s);
    if(active)drawStroke(ctx,active);
    find('[data-undo]').disabled=!strokes.length;
    find('[data-redo]').disabled=!redo.length;
    const empty=!strokes.some(s=>s.tool!=='eraser')&&(!background||original.type==='sketch');
    for(const b of dialog.querySelectorAll('[data-insert],[data-attach]'))b.disabled=busy||!!active||empty;
  }
  function hint(){
    const help=tool==='label'?'Click the canvas to place a label.':tool==='eraser'?'Erase drawn marks.':
      copy?.checked?(standalone?'The original will stay linked to its problems.':'Only this problem will use the copy.'):
      count?'Edits update '+count+' linked problem'+(count===1?'':'s')+'.':
      standalone?'Drag to draw. '+(window.memo.isMac?'Cmd':'Ctrl')+'+Z to undo.':'Saved in Sketches when you save the problem.';
    find('[role=status]').textContent=help;
  }
  let beforeCopy;
  if(copy)copy.onchange=()=>{
    if(copy.checked){
      beforeCopy=name.value;
      name.value=copyName(beforeCopy);
    }else if(name.value===copyName(beforeCopy))name.value=beforeCopy;
    if(count)find('.shared-count').hidden=copy.checked;
    find('[data-insert]').textContent=copy.checked?(standalone?'Save copy':'Use copy'):submitLabel;
    hint();
  };
  function selectTool(next){
    tool=next;
    for(const b of dialog.querySelectorAll('[data-tool]'))b.setAttribute('aria-pressed',String(b.dataset.tool===tool));
    find('.label-strip').hidden=tool!=='label';
    hint();
    if(tool==='label')label.focus();
  }
  for(const b of dialog.querySelectorAll('[data-tool]'))b.onclick=()=>selectTool(b.dataset.tool);
  for(const [name,hex] of Object.entries(colors)){
    const b=document.createElement('button');
    b.title=name;b.setAttribute('aria-label',name+' ink');
    b.style.setProperty('--swatch',hex);
    b.setAttribute('aria-pressed',String(hex===color));
    b.onclick=()=>{
      color=hex;
      for(const el of find('.swatches').children)el.setAttribute('aria-pressed',String(el===b));
      if(tool==='eraser')selectTool('pen');
    };
    find('.swatches').append(b);
  }
  function point(e){
    const r=canvas.getBoundingClientRect();
    const fit=(n,limit)=>Math.round(Math.min(limit,Math.max(0,n)));
    return [fit((e.clientX-r.left)*canvas.width/r.width,canvas.width),fit((e.clientY-r.top)*canvas.height/r.height,canvas.height)];
  }
  function finish(){
    strokes.push(active);
    redo.length=0;
    active=null;pointer=null;
    paint();
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0||active||busy)return;
    if(tool==='label'&&!label.value.trim()){label.focus();return;}
    const size=Number(find('select').value);
    active={tool,color,size:tool==='eraser'?size*6:size,points:point(e)};
    if(tool==='label'){active.text=label.value.trim();finish();label.select();return;}
    pointer=e.pointerId;
    canvas.setPointerCapture(pointer);
    paint();
  };
  function extend(e){
    const p=active.points,[x,y]=point(e);
    if(x===p.at(-2)&&y===p.at(-1))return;
    if(active.tool==='pen'||active.tool==='eraser')p.push(x,y);
    else p.splice(2,2,x,y);
  }
  canvas.onpointermove=e=>{
    if(pointer!==e.pointerId||!active)return;
    const events=e.getCoalescedEvents?.();
    if(events?.length)for(const sample of events)extend(sample);
    else extend(e);
    if(!frame)frame=requestAnimationFrame(()=>{frame=null;if(active)paint();});
  };
  canvas.onpointerup=e=>{
    if(pointer!==e.pointerId||!active)return;
    extend(e);finish();
  };
  canvas.onlostpointercapture=canvas.onpointercancel=e=>{
    if(pointer===e.pointerId){active=null;pointer=null;paint();}
  };
  function transfer(from,to){
    if(!active&&from.length){to.push(from.pop());paint();}
  }
  find('[data-undo]').onclick=()=>transfer(strokes,redo);
  find('[data-redo]').onclick=()=>transfer(redo,strokes);
  dialog.onkeydown=e=>{
    if(e.target===label||e.target===name||!(e.ctrlKey||e.metaKey))return;
    const key=e.key.toLowerCase();
    if(key==='z'||key==='y'){
      e.preventDefault();
      if(key==='y'||e.shiftKey)transfer(redo,strokes);else transfer(strokes,redo);
    }
  };
  async function insert(attach){
    if(busy||active)return;
    busy=true;
    paint();
    try{
      let drawing;
      if(!strokes.length&&source)drawing={type:'image',png:source};
      else{
        const result=document.createElement('canvas');
        result.width=canvas.width;result.height=canvas.height;
        const combined=result.getContext('2d');
        combined.fillStyle='#fff';combined.fillRect(0,0,result.width,result.height);
        if(background)combined.drawImage(background,0,0);
        combined.drawImage(canvas,0,0);
        drawing={type:'sketch',png:result.toDataURL('image/png').split(',')[1],strokes,background:source,title:name.value.trim()};
        if(linked&&!copy.checked)Object.assign(drawing,{sketchId:linked.id,edited:true});
      }
      await save(drawing,attach);
      dialog.close();
    }catch(e){
      busy=false;paint();
      find('[role=status]').textContent=e.message;
    }
  }
  find('[data-insert]').onclick=()=>insert(false);
  if(find('[data-attach]'))find('[data-attach]').onclick=()=>insert(true);
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  for(const b of dialog.querySelectorAll('[data-cancel]'))b.onclick=()=>{if(!busy)dialog.close();};
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);
  selectTool('pen');paint();dialog.showModal();
}
