'use strict';

function queueControls(size,overdue){
  return `<div class="heading queue-heading">
    <div class="inline"><h2>Review queue <span class="counter">${size}</span></h2>
      ${size?'<span class="inline sub queue-order">'+icon('ArrowDownWideNarrow')+' Oldest first</span>':''}
    </div>
    ${size?`<div class="actions">
      ${overdue?`<button class="small outline" data-act="backlog">${icon('CalendarRange')}Redistribute backlog</button>`:''}
      <button class="small outline" data-act="skip">${icon('CalendarClock')}Skip today</button>
    </div>`:''}
  </div>`;
}

function scheduleNotices(){
  const current=[],earlier=[];
  for(const item of data.undoable){
    const skip=item.kind==='skip',today=item.day===data.today;
    const summary=skip?(today?'Today skipped':'Skipped '+date(item.day)):
      'Backlog redistributed'+(today?'':' on '+date(item.day));
    const row=`<div class="schedule-notice ${skip?'skip-notice':''}">
      ${icon(skip?'CalendarClock':'CalendarRange')}
      <div class="grow"><b>${summary}</b> · ${item.count} review${item.count===1?'':'s'} moved</div>
      <button class="link small" data-act="undoSchedule" data-batch="${esc(item.batch)}" title="Restore the previous due dates">${icon('Undo2')}Undo</button>
    </div>`;
    (today?current:earlier).push(row);
  }
  return current.join('')+(earlier.length?`<details class="history"><summary>Previous schedule changes you can undo (${earlier.length})</summary>${earlier.join('')}</details>`:'');
}

function scheduleHistory(id){
  const rows=data.reschedules.filter(r=>r.problem===id);
  if(!rows.length)return '';
  return `<details><summary>Schedule changes (${rows.length})</summary>
    ${rows.map(r=>`<div class="history"><div class="split">
      <b>${r.kind==='skip'?'Skipped day':'Redistributed backlog'} · ${date(r.day)}</b>
      <span>${date(r.due)} → ${date(r.next)}</span></div>
      ${r.undone?`<div class="meta">Undone on ${date(r.undone)}</div>`:''}</div>`).join('')}
  </details>`;
}

function scheduleTable(plan){
  const peak=Math.max(...plan.days.map(d=>d.scheduled+d.added));
  return `<table class="plan-table">
    <thead><tr><th scope="col">Review date</th><th scope="col">Scheduled</th><th scope="col">Added</th><th scope="col">Total</th></tr></thead>
    <tbody>${plan.days.map(d=>{
      const weekday=new Date(d.day+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'});
      return `<tr><th scope="row">${weekday}, ${date(d.day)}</th><td>${d.scheduled}</td>
        <td class="added">${d.added?'+'+d.added:'—'}</td>
        <td><div class="plan-total"><span class="plan-track" aria-hidden="true">
          <i data-width="${100*d.scheduled/peak}"></i><i data-width="${100*d.added/peak}"></i>
        </span><b>${d.scheduled+d.added}</b></div></td></tr>`;
    }).join('')}</tbody>
  </table>`;
}

function previewDialog(kind){
  const skip=kind==='skip';
  const title=skip?'Skip today':'Redistribute backlog';
  const count=data.problems.filter(p=>due(p)&&(skip||p.due<data.today)).length;
  const note=skip?'Today will be marked skipped in yellow. Completed reviews stay recorded.':
    'Reviews due today stay in your queue. Past missed days stay missed.';
  dialog(title,`<div class="body" id="schedule-preview">
    <div class="plan-intro"><span class="tile ${skip?'orange':'blue'}">${icon(skip?'CalendarClock':'CalendarRange')}</span>
      <div><h3>Move ${count} ${skip?'unfinished':'overdue'} review${count===1?'':'s'}</h3><p>${note}</p></div></div>
    <div class="plan-choices" role="radiogroup" aria-label="Redistribution window">
      ${[1,3,7].map(n=>`<label><input type="radio" name="window" value="${n}" ${n===3?'checked':''}>${n===1?'Tomorrow':'Next '+n+' days'}</label>`).join('')}
    </div>
    <div id="plan-results" aria-live="polite"></div>
    <p class="plan-hint">Intervals stay the same. Undo is available until you review or move one of these problems again.</p>
  </div>`,closeBtn+`<button class="primary" id="apply-plan" disabled>${skip?'Skip today':'Redistribute'}</button>`);
  const root=$('#schedule-preview'),results=$('#plan-results'),apply=$('#apply-plan');
  const day=data.today;
  let revision=0,plan;
  async function loadPlan(){
    const request=++revision;
    apply.disabled=true;
    $('#alert').textContent='';
    const span=Number(root.querySelector(':checked').value);
    try{
      const preview=await call('previewSchedule',{kind,span});
      if(request!==revision||!root.isConnected||!modal.open)return;
      if(preview.day!==day||preview.moves.length!==count)throw Error('The queue changed. Close this preview and try again.');
      plan=preview;
      results.innerHTML=scheduleTable(plan)+`<details class="plan-problems">
        <summary>View moved problems (${count})</summary><div></div></details>`;
      for(const bar of results.querySelectorAll('[data-width]'))bar.style.width=bar.dataset.width+'%';
      const details=results.querySelector('details');
      details.ontoggle=()=>{
        if(!details.open||details.lastElementChild.childElementCount)return;
        const indexed=new Map(data.problems.map(p=>[p.id,p]));
        details.lastElementChild.innerHTML=preview.moves.map(m=>{
          const p=indexed.get(m.problem);
          return `<div class="split"><span class="grow">${esc(p.title)} <span class="sub">${esc(p.source)}</span></span>
            <span class="sub">${date(m.due)} → ${date(m.next)}</span></div>`;
        }).join('');
      };
      apply.disabled=false;
    }catch(e){
      if(request===revision&&root.isConnected&&modal.open){results.replaceChildren();error(e);}
    }
  }
  root.onchange=loadPlan;
  apply.onclick=async()=>{
    if(apply.disabled)return;
    apply.disabled=true;
    for(const input of root.querySelectorAll('input'))input.disabled=true;
    try{
      await call('reschedule',plan);
      modal.close();
      selected=null;
      await refresh();
    }catch(e){
      for(const input of root.querySelectorAll('input'))input.disabled=false;
      error(e);
    }
  };
  loadPlan();
}
