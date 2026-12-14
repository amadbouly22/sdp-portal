// Suggested evaluation: pre-fills the Evaluations form from the evaluation draft (never saved until the user commits)
const SUG_MODE={'Supervisor (own team)':'Supervisor evaluation (own team)','External evaluator':'External evaluation (another team)'};
function sugParse(draft,stage){
  const S=STAGES[stage],out={scores:{},comments:{},summary:'',n:0};
  S.g.forEach((g,gi)=>{out.scores[gi]=g[2].map(()=>null);out.comments[gi]=g[2].map(()=>'')});
  (draft||'').split(/\r?\n/).forEach(line=>{
    let m=line.match(/^SCORE\s*\|\s*(.+?)\s*\|\s*(\d+(?:\.\d+)?|n\/a)\s*\|\s*(.*)$/i);
    if(m){S.g.forEach((g,gi)=>g[2].forEach((c,ci)=>{if(c.toLowerCase()===m[1].toLowerCase()){const v=m[2].toLowerCase()==='n/a'?null:Math.max(0,Math.min(10,Math.round(+m[2])));out.scores[gi][ci]=v;out.comments[gi][ci]=m[3];if(v!=null)out.n++}}));return}
    m=line.match(/^SUMMARY\s*\|\s*(.*)$/i);if(m)out.summary=m[1];
  });
  // comments for n/a rows still come through
  return out;
}
function sugFind(team,stage,role){
  const mode=SUG_MODE[role];
  const rs=(DB.evalreq||[]).filter(r=>r.team===team&&r.stage===stage&&r.mode===mode);
  const ready=rs.filter(r=>r.draft&&/^SCORE\s*\|/im.test(r.draft)).pop();
  if(ready)return {state:'ready',req:ready,form:sugParse(ready.draft,stage)};
  const pend=rs.filter(r=>!r.draft).pop();
  if(pend)return {state:'pending',req:pend};
  const nos=rs.filter(r=>r.draft).pop();
  if(nos)return {state:'noscores',req:nos};
  return {state:'none'};
}
function sugSource(team,stage){ // report text available for this team and stage
  return (DB.evalreq||[]).filter(r=>r.team===team&&r.stage===stage&&r.report_text&&r.report_text.length>=200).pop();
}
// Evaluator-edited Final Report ratings: re-derive band labels and align wording at save
function bandWord(v){return v>=9?'Exemplary':v>=7?'Satisfactory':v>=5?'Developing':v>=2?'Unsatisfactory':'Unacceptable'}
function bandCase(orig,nb){return /^[A-Z]/.test(orig)?nb:nb.toLowerCase()}
function adjustCommentBand(cm,nb){
  if(!cm)return cm;
  const alt='Exemplary|Satisfactory|Developing|Unsatisfactory|Unacceptable';
  cm=cm.replace(new RegExp('(^|\\.\\s)('+alt+')( band)(?=\\s*[:.])','gi'),(m,pre,b,tail)=>pre+bandCase(b,nb)+tail);
  cm=cm.replace(new RegExp('((?:[Mm]eets|[Ss]atisfies|[Mm]et) the )('+alt+')( band)','gi'),(m,pre,b,tail)=>pre+bandCase(b,nb)+tail);
  cm=cm.replace(new RegExp('\\b('+alt+')( band)(?= (?:met|satisfied|achieved|confirmed))','gi'),(m,b,tail)=>bandCase(b,nb)+tail);
  return cm;
}
function rederiveSeparate(o,baseScores){
  const S=STAGES[o.stage];if(!S||!S.separate)return o;
  const changed=[];
  o.summary=String(o.summary||'').replace(/\n\nEvaluator adjustments on save:[\s\S]*$/,'');
  Object.keys(o.scores).forEach(gi=>{S.g[gi][2].forEach((c,ci)=>{
    const v=o.scores[gi][ci];if(v==null)return;
    const nb=bandWord(v);
    let cm=String(o.comments[gi][ci]||'').replace(/\s*\[Evaluator adjusted the rating from[^\]]*\]/g,'');
    cm=adjustCommentBand(cm,nb);
    const bv=baseScores&&baseScores[gi]?baseScores[gi][ci]:null;
    if(bv!=null&&bv!==v){changed.push({c,from:bv,to:v});
      cm=(cm?cm+' ':'')+'[Evaluator adjusted the rating from '+bv+' ('+bandWord(bv)+') to '+v+' ('+nb+'); the evidence notes above are retained from the suggested draft.]'}
    o.comments[gi][ci]=cm;
  })});
  if(changed.length){
    const vs=Object.values(o.scores).flat().filter(x=>x!=null);
    const mean=vs.length?(vs.reduce((a,b)=>a+b,0)/vs.length).toFixed(1):'-';
    o.summary=(o.summary||'')+'\n\nEvaluator adjustments on save: '+changed.map(x=>x.c+' '+x.from+' to '+x.to+' ('+bandWord(x.from)+' to '+bandWord(x.to)+')').join('; ')+'. Recomputed mean of the 15 ratings: '+mean+'/10. Band labels in this evaluation follow the evaluator\'s ratings; evidence comments are retained from the suggested draft where factual.';
  }
  return o;
}
function sugBaselineScores(reqId,stage){const r=(DB.evalreq||[]).find(x=>x.id===reqId);if(!r||!r.draft)return null;return sugParse(r.draft,stage).scores}
function descOf(st,c){const d=(window.FORM_DESC||{})[st];if(!d||!d[c])return '';return '<details class="fdesc"><summary>Official form descriptors</summary>'+d[c].map((t,i)=>'<div><b>'+FORM_BANDS[i]+'</b>: '+esc(t)+'</div>').join('')+'</details>'}
function view_evals(m){
  if(!DB.team.length){m.innerHTML=head('Evaluations','Add a team first.')+'<div class="panel">Go to Teams and add a team.</div>';return}
  if(!EV.team||!DB.team.find(t=>t.id===EV.team)){EV.team=DB.team[0].id;const dd=teamDefaults(EV.team,true);delete dd.fromReq;Object.assign(EV,dd)}
  if(!STAGES[EV.stage])EV.stage='C';
  const S=STAGES[EV.stage];
  const separate=!!S.separate;
  const saved=DB.evaluation.find(e=>e.team===EV.team&&e.stage===EV.stage&&e.role===EV.role);
  const sg=sugFind(EV.team,EV.stage,EV.role);
  const useSug=sg.state==='ready'&&(!saved||window.__loadSug);
  const src=useSug?{scores:sg.form.scores,comments:sg.form.comments,summary:sg.form.summary}:(saved||{scores:{},comments:{},summary:''});
  window.__loadSug=false;
  const tt=teamTotals(EV.team);
  const dt=sg.req?(sg.req.created||'').slice(0,10):'';
  let status='';
  if(saved)status=`<div class="flag good">Committed evaluation saved${saved.date?' on '+esc(saved.date):''}.${sg.state==='ready'?' A suggested draft also exists (not applied).':''}</div>`;
  else if(sg.state==='ready')status=`<div class="flag sug">SUGGESTED DRAFT (draft requested ${esc(dt)}). These scores and comments are not your decision until you review, edit and press Commit. Criteria marked "not scored" need your own judgment.</div>`;
  else if(sg.state==='pending')status=`<div class="flag sug">Suggestion requested ${esc(dt)}, waiting for the draft. Ratings stay unset until then.</div>`;
  else if(sg.state==='noscores')status=`<div class="flag sug">A draft exists for this team, stage and mode, but it has no per-criterion scores. Open it under Evaluation Drafts, or request a new suggestion.</div>`;
  else status=`<div class="flag sug">No suggestion yet for this team, stage and mode. Ratings are unset (no default score).</div>`;
  status=`<div class="hint" style="margin-bottom:6px">${separate?'To attach a report for this stage, use Evaluation Drafts and select Final Report.':('Report PDF: '+pdfBar(EV.team))}</div>`+status;
  const canReq=!saved&&(sg.state==='none'||sg.state==='noscores');
  const loadBtn=saved&&sg.state==='ready'?' <button class="btn ghost" id="loadsug">Load suggestion into form</button>':'';
  m.innerHTML=head('Evaluations','One evaluation per team and stage. Use Final Report for the separate 15-criterion project assessment.')+
  `<div class="panel"><div class="row"><div><label>Team</label><select id="et">${DB.team.map(t=>`<option value="${t.id}" ${t.id===EV.team?'selected':''}>Team ${esc(t.no)} - ${esc(t.title)}</option>`).join('')}</select></div>
  <div><label>Stage</label><select id="es">${Object.keys(STAGES).map(k=>`<option value="${k}" ${k===EV.stage?'selected':''}>${esc(STAGES[k].name)}${STAGES[k].separate?'':' ('+STAGES[k].w+' marks)'}</option>`).join('')}</select></div>
  <div><label>Evaluating as</label><select id="er">${['Supervisor (own team)','External evaluator'].map(r=>`<option ${r===EV.role?'selected':''}>${r}</option>`).join('')}</select></div></div>
  ${separate?`<div class="flag good"><strong>Separate project evaluation.</strong> These ratings do not change Stage A–E or the course total.</div><div class="hint">Form fields: Email, Name, Team (selected above) and Comments below. Nothing is sent to Google Forms.</div>`:''}${status}<div style="margin-top:8px">${canReq?'<button class="btn" id="reqsug">Suggest evaluation</button>':''}${loadBtn}<span id="sugmsg" class="hint"></span></div></div>
  <div class="row"><div class="panel" style="flex:2"><h2>${esc(S.name)}</h2>${S.g.map((g,gi)=>`<div class="scorebox"><b>${esc(g[0])}</b> ${separate?'<span class="chip final-scale">0–10 per criterion</span>':`<span class="chip">${g[1]} pts</span>`}${g[2].map((c,ci)=>{const v=((src.scores||{})[gi]||[])[ci];const unset=v==null;const cm=((src.comments||{})[gi]||[])[ci]||'';const tag=useSug?(unset?'<span class="chip">not scored in the draft</span>':'<span class="badge sugb">SUGGESTED</span>'):'';return `<label>${esc(c)} ${tag}</label>${descOf(EV.stage,c)}<div class="range-wrap">${separate?`<select aria-label="${esc(c)} rating" data-unset="${unset?1:0}" data-g="${gi}" data-c="${ci}" class="rng final-rating"><option value="" ${unset?'selected':''}>Choose a score</option>${Array.from({length:11},(_,n)=>`<option value="${n}" ${v===n?'selected':''}>${n}</option>`).join('')}</select>`:`<input aria-label="${esc(c)}" type="range" min="0" max="10" value="${unset?0:v}" data-unset="${unset?1:0}" data-g="${gi}" data-c="${ci}" class="rng ${unset?'unset':''}">`}<span class="score-out">${unset?'-':v}</span></div><div class="band">${unset?'Not scored yet':BANDS(v)}</div><textarea style="min-height:${useSug&&cm?110:44}px" data-cg="${gi}" data-cc="${ci}" placeholder="Strengths, weaknesses, recommendation">${esc(cm)}</textarea>`}).join('')}</div>`).join('')}
  <label for="sum">${separate?'Comments (required)':'Overall comments to the team'} ${useSug&&src.summary?'<span class="badge sugb">SUGGESTED</span>':''}</label><textarea id="sum" style="min-height:90px">${esc(src.summary||'')}</textarea>
  <div style="margin-top:14px;text-align:right"><span id="live" class="ok"></span> <button class="btn" id="saveev">${separate?'Save separate evaluation':useSug?'Commit as my final evaluation':'Save evaluation'}</button></div>
  <div class="hint" style="margin-top:10px">${separate?'Copy or export for manual review (no submission):':'Export for the official form (official form link not yet added):'} <button class="btn sm ghost" id="copyev">Copy</button> <button class="btn sm" id="finalev">Final form report</button> <button class="btn sm ghost" id="docxev">Word (.docx)</button> <button class="btn sm ghost" id="xlsxev">Excel (.xlsx)</button> <button class="btn sm ghost" id="csvev">Download CSV</button> <button class="btn sm ghost" id="prtev">Print layout</button></div></div>
  <div class="panel"><h2>Weighted total (supervisor evaluations)</h2>${gradedStageKeys().map(k=>`<div class="kpi"><span>${k}. ${STAGES[k].name.split(' - ')[1]} (${STAGES[k].w}%)</span><b>${tt.out[k]!=null?tt.out[k].toFixed(1):'-'} / ${STAGES[k].w}</b></div>`).join('')}<div class="kpi total"><span>Running total</span><b>${tt.all.toFixed(1)} / 100</b></div>${flags(EV.team).map(x=>`<div class="flag ${x[0]}">${esc(x[1])}</div>`).join('')}<div class="hint" style="margin-top:8px">Only committed evaluations count here. Suggestions are never counted.</div></div></div>`;
  const recalc=()=>{if(separate){const scored=m.querySelectorAll('.rng[data-unset="0"]').length;$('#live').textContent=scored+' of '+FINAL_REPORT_CRITERIA.length+' criteria rated';return}let pts=0,miss=0;S.g.forEach((g,gi)=>{const a=[...m.querySelectorAll(`.rng[data-g="${gi}"]`)];a.forEach(x=>{if(x.dataset.unset==='1')miss++});pts+=a.map(x=>x.dataset.unset==='1'?0:+x.value).reduce((x,y)=>x+y,0)/a.length/10*g[1]});$('#live').textContent='This evaluation: '+pts.toFixed(1)+' / '+S.w+(miss?' ('+miss+' criteria not scored, counted as 0)':'')};
  m.querySelectorAll('.rng').forEach(r=>r.oninput=()=>{r.dataset.unset=r.value===''?'1':'0';r.classList.remove('unset');r.nextSibling.textContent=r.value||'-';r.parentNode.nextSibling.textContent=r.value===''?'Not scored yet':BANDS(+r.value);const b=r.parentNode.previousSibling;if(b&&b.querySelector){const t=b.querySelector('.sugb');if(t){t.textContent='EDITED';t.classList.add('ed')}}recalc()});
  m.querySelectorAll('textarea[data-cg]').forEach(t=>t.addEventListener('input',()=>{const l=t.previousSibling&&t.previousSibling.previousSibling&&t.previousSibling.previousSibling.previousSibling;const b=l&&l.querySelector&&l.querySelector('.sugb');if(b){b.textContent='EDITED';b.classList.add('ed')}}));
  recalc();
  $('#et').onchange=e=>{EV.team=e.target.value;const dd=teamDefaults(EV.team,true);if(separate)delete dd.stage;delete dd.fromReq;Object.assign(EV,dd);route()};$('#es').onchange=e=>{EV.stage=e.target.value;route()};$('#er').onchange=e=>{EV.role=e.target.value;route()};
  const collect=()=>{const scores={},comments={};S.g.forEach((g,gi)=>{scores[gi]=[...m.querySelectorAll(`.rng[data-g="${gi}"]`)].map(x=>x.dataset.unset==='1'?null:+x.value);comments[gi]=g[2].map((_,ci)=>m.querySelector(`[data-cg="${gi}"][data-cc="${ci}"]`).value)});return {team:EV.team,stage:EV.stage,role:EV.role,scores,comments,summary:$('#sum').value,date:new Date().toISOString().slice(0,10)}};
  $('#saveev').onclick=async()=>{const o0=collect();const o=saved&&saved.id?{...saved,...o0}:o0;if(separate){const sugId=useSug?sg.req.id:(saved&&saved.from_suggestion);if(sugId)rederiveSeparate(o,sugBaselineScores(sugId,EV.stage))}if(separate&&(Object.values(o.scores).flat().some(x=>x==null)||!o.summary.trim())){alert('Choose all 15 ratings and enter Comments before saving.');return}if(!separate&&o.scores&&Object.values(o.scores).flat().some(x=>x==null)&&!confirm('Some criteria are not scored. They count as 0 in the total. Commit anyway?'))return;if(saved&&saved.id)o.id=saved.id;if(useSug){o.committed=true;o.from_suggestion=sg.req.id}if(await save('evaluation',o))route()};
  if($('#reqsug'))$('#reqsug').onclick=async()=>{const s=sugSource(EV.team,EV.stage);const msg=$('#sugmsg');
    if(!s||(separate&&!s.pdf_path)){msg.innerHTML=' <b style="color:#b42318">No report text for this team and stage is stored. Upload the report under Evaluation Drafts first.</b>';return}
    const ok=await save('evalreq',{team:EV.team,stage:EV.stage,mode:SUG_MODE[EV.role],file:s.file,...(separate?{pdf_path:s.pdf_path,pdf_name:s.pdf_name||s.file}:{}),status:'pending',report_text:s.report_text,rubric:rubricSnapshot(EV.stage),prechecks:preChecks(s.report_text,EV.stage),draft:'',notes:'',wants:'per-criterion SCORE lines for the Evaluations form'});
    if(ok)route()};
  if($('#loadsug'))$('#loadsug').onclick=()=>{if(confirm('Replace the form values with the suggestion? Your saved evaluation is not changed until you commit.')){window.__loadSug=true;window.__forceSug=true;route()}};
  const formExport=async kind=>{const o=collect();if(separate){const sugId=useSug?sg.req.id:(saved&&saved.from_suggestion);if(sugId)rederiveSeparate(o,sugBaselineScores(sugId,EV.stage))}const one=x=>String(x||'').replace(/\s*\n\s*/g,' ');let d='';S.g.forEach((g,gi)=>g[2].forEach((c,ci)=>{d+='SCORE | '+c+' | '+(o.scores[gi][ci]==null?'n/a':o.scores[gi][ci])+' | '+one(o.comments[gi][ci])+'\n'}));d+='SUMMARY | '+one(o.summary)+'\n';
    const r={team:o.team,stage:o.stage,mode:o.role,status:saved?'committed evaluation':'working copy (not committed)',file:'',draft:d};
    try{$('#live').textContent='Preparing...';const x=kind==='docx'?await exportDocx(r,d):await exportXlsx(r,d);window.__lastExport={name:x.name,size:x.blob.size,blob:x.blob};dlBlob(x.name,x.blob);$('#live').textContent='Saved '+x.name}catch(e){$('#live').textContent='Export failed: '+e.message}};
  $('#docxev').onclick=()=>formExport('docx');$('#xlsxev').onclick=()=>formExport('xlsx');
  $('#finalev').onclick=async()=>{const o=collect();try{$('#live').textContent='Preparing...';await loadScript(DOCX_URL);const D=window.docx;
    const strip=t=>String(t||'').replace(/^\s*(Exemplary|Satisfactory|Developing|Unsatisfactory|Unacceptable)\s*\(\d+\s*-\s*\d+\)[^.]*\.\s*(Evidence( in the text)?:\s*)?/i,'').trim();
    const gi=FORM_GROUP[EV.stage]!=null?FORM_GROUP[EV.stage]:0;const kids=[];
    const title=t=>new D.Paragraph({spacing:{after:200},children:[new D.TextRun({text:t,bold:true,color:'0B4D3A',size:32})]});
    kids.push(title('Detailed Comments:'));
    S.g[gi][2].forEach((c,ci)=>{const cm=strip(o.comments[gi][ci]);if(!cm)return;
      kids.push(new D.Paragraph({keepNext:true,spacing:{before:160,after:60},children:[new D.TextRun({text:c,bold:true,size:18})]}));
      cm.split(/\n+/).forEach(p=>kids.push(new D.Paragraph({spacing:{after:80},children:[new D.TextRun({text:p.trim(),size:18})]})))});
    if(o.summary&&o.summary.trim()){kids.push(new D.Paragraph({keepNext:true,spacing:{before:360,after:120},children:[new D.TextRun({text:'Overall Comments:',bold:true,color:'0B4D3A',size:32})]}));
      o.summary.split(/\n+/).forEach(p=>kids.push(new D.Paragraph({spacing:{after:80},children:[new D.TextRun({text:p.trim(),size:18})]})))}
    const doc=new D.Document({creator:'SDP Portal',title:'Detailed Comments',styles:{default:{document:{run:{font:'Calibri',size:18}}}},sections:[{properties:{page:{size:{width:11906,height:16838},margin:{top:1440,bottom:1440,left:1440,right:1440}}},children:kids}]});
    const blob=await D.Packer.toBlob(doc);const nm='Detailed Comments - Team '+((DB.team.find(t=>t.id===EV.team)||{}).no||'')+' Stage '+EV.stage+'.docx';window.__lastExport={name:nm,size:blob.size,blob};dlBlob(nm,blob);$('#live').textContent='Saved '+nm}catch(e){$('#live').textContent='Export failed: '+e.message}};
  const table=()=>{const o=collect();return S.g.flatMap((g,gi)=>g[2].map((c,ci)=>({group:g[0],weight:g[1],criterion:c,score:o.scores[gi][ci]==null?'':o.scores[gi][ci],comment:o.comments[gi][ci]})))};
  const OFF=!!(window.FORM_DESC&&FORM_DESC[EV.stage]);
  const offText=o=>{let t=(FORM_TITLES[EV.stage]||FORM_TITLE)+'\nEmail: amadbouly@kau.edu.sa\n'+(separate?'Name':'Evaluator')+': Ayman I. Madbouly\nTeam: '+teamName(o.team)+'\n\n';let n=0;S.g.forEach((g,gi)=>{if(gi!==FORM_GROUP[EV.stage])return;g[2].forEach((c,ci)=>{t+=c+': '+(o.scores[gi][ci]==null?'(not scored)':o.scores[gi][ci])+'\n'})});const cm=[];S.g.forEach((g,gi)=>g[2].forEach((c,ci)=>{if(o.comments[gi][ci])cm.push(c+': '+o.comments[gi][ci])}));t+='\nComments:\n'+[o.summary].concat(cm).filter(Boolean).join('\n\n');return t};
  $('#copyev').onclick=()=>{const o=collect();if(OFF){navigator.clipboard.writeText(offText(o));$('#live').textContent='Copied (official form layout)';return}let t=`${teamName(o.team)}\nStage ${S.name}\nEvaluator role: ${o.role}\n`;table().forEach(r=>t+=`${r.criterion}: ${r.score===''?'not scored':r.score+'/10'} - ${r.comment}\n`);t+='\nOverall: '+o.summary;navigator.clipboard.writeText(t);$('#live').textContent='Copied'};
  $('#csvev').onclick=()=>{if(OFF){const o=collect();const r=[{Field:'Email',Value:'amadbouly@kau.edu.sa'},{Field:separate?'Name':'Evaluator',Value:'Ayman I. Madbouly'},{Field:'Team',Value:teamName(o.team)}].concat(table().filter(x=>x.group===S.g[FORM_GROUP[EV.stage]][0]).map(x=>({Field:x.criterion,Value:x.score}))).concat([{Field:'Comments',Value:offText(o).split('Comments:\n')[1]||''}]);dl('official-form-team'+(DB.team.find(t=>t.id===EV.team)||{}).no+'-stage'+EV.stage+'.csv',csvOf(r),'text/csv');return}dl('evaluation-team'+(DB.team.find(t=>t.id===EV.team)||{}).no+'-stage'+EV.stage+'.csv',csvOf(table().map(r=>({Team:teamName(EV.team),Stage:S.name,Role:EV.role,Group:r.group,'Group weight':r.weight,Criterion:r.criterion,'Score (0-10)':r.score,Comment:r.comment}))),'text/csv')}
  $('#prtev').onclick=()=>{const o=collect();const w=window.open('','_blank');if(!w)return;w.document.write(`<title>Evaluation</title><body style="font-family:Arial;max-width:800px;margin:20px"><h2>${esc(teamName(o.team))}</h2><div>${esc(S.name)} | ${esc(o.role)} | ${esc(o.date)}</div>${S.g.map((g,gi)=>`<h3>${esc(g[0])}${separate?'':' ('+g[1]+' pts)'}</h3><table border=1 cellpadding=6 style="border-collapse:collapse;width:100%"><tr><th>Criterion</th><th>Score /10</th><th>Comments</th></tr>${g[2].map((c,ci)=>`<tr><td>${esc(c)}</td><td align=center>${o.scores[gi][ci]==null?'-':o.scores[gi][ci]}</td><td>${esc(o.comments[gi][ci]).replace(/\n/g,'<br>')}</td></tr>`).join('')}</table>`).join('')}<h3>Overall</h3><p>${esc(o.summary).replace(/\n/g,'<br>')}</p><script>setTimeout(()=>print(),300)<\/script>`);w.document.close()};
}
