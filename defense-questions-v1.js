/* Defense preparation is independent of grading. */
(function(){
const kinds={clarify:'Clarify an unclear point',weakness:'Discuss a documented weakness',improve:'Improve the next stage'};
const stageIds=['A','B','C','D','E','F'];
const ownRows=()=>DB.defense_request||[];
let loadedDB=null;
function candidates(team,stage){
  const out=new Map();
  function add(path,name,text){if(!path)return;const key='pdf:'+path;const old=out.get(key);out.set(key,{key,path,name:name||'Stored report PDF',text:text||old?.text||''});}
  for(const r of DB.evalreq||[]){if(r.team!==team.id||r.stage!==stage||r.status==='cancelled')continue;if(r.pdf_path)add(r.pdf_path,r.pdf_name||r.file,r.report_text);else if(r.report_text?.trim().length>=200){const key='text:'+r.id;out.set(key,{key,path:'',name:(r.file||'Saved report')+' (text only)',text:r.report_text});}}
  if(team.pdf_stage===stage)add(team.pdf_path,team.pdf_name,'');
  return [...out.values()].reverse();
}
function validQuestions(r){return Array.isArray(r.questions)&&r.questions.length>=5&&r.questions.length<=10&&r.questions.every(q=>q&&Object.hasOwn(kinds,q.role)&&typeof q.question==='string'&&q.question.trim()&&typeof q.evidence==='string'&&q.evidence.trim());}
function el(tag,text){const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;}
function btn(text,fn){const n=el('button',text);n.type='button';n.className='btn';n.onclick=fn;return n;}
function dropdown(label){const n=el('select');n.setAttribute('aria-label',label);return n;}
function opt(n,value,text){const x=el('option',text);x.value=value;n.append(x);}
function copyText(r){return [teamName(r.team)+' | Stage '+r.stage,r.pdf_name||'Submitted report',r.coverage_note||'',...r.questions.map((q,i)=>`${i+1}. [${kinds[q.role]}] ${q.question}\nReport reference: ${q.evidence}`)].filter(Boolean).join('\n\n');}
window.view_defense=function(m){
  m.innerHTML='';const intro=el('div');intro.innerHTML=head('Defense Questions','Prepare 5–10 report-specific questions before the team discussion. No grades or evaluations are created.');m.append(intro);
  const p=el('div');p.className='panel';m.append(p);p.append(el('h2','Select the submitted report'));
  const team=dropdown('Team'), stage=dropdown('Stage'), source=dropdown('Stored report');
  const file=el('input');file.type='file';file.accept='.pdf,application/pdf';file.setAttribute('aria-label','Upload the submitted PDF');
  const status=el('p');status.setAttribute('role','status');
  const reportNote=el('p');reportNote.className='hint';
  const teams=DB.team||[];
  opt(team,'','Choose a team');for(const t of teams)opt(team,t.id,'Team '+t.no+' - '+t.title+(t.pdf_name?' ('+t.pdf_name+')':''));
  opt(stage,'','Choose a stage');for(const st of stageIds)opt(stage,st,STAGES[st]?.name||(st==='F'?'F - Final Report':'Stage '+st));
  let options=[];
  function refresh(){const t=teams.find(x=>x.id===team.value);options=t&&stage.value?candidates(t,stage.value):[];source.replaceChildren();opt(source,'','Choose a stored report');for(const x of options)opt(source,x.key,x.name);if(options.length===1)source.value=options[0].key;file.value='';reportNote.textContent=options.length?'Confirm the exact submission below, or upload a different PDF for this request.':'No report is tagged to this exact team and stage. Upload the submitted PDF below.';}
  team.onchange=stage.onchange=refresh;source.onchange=()=>{file.value='';};file.onchange=()=>{if(file.files[0])source.value='';};
  const view=btn('View selected PDF',()=>{const x=options.find(x=>x.key===source.value);if(x?.path)viewPdf(x.path);else status.textContent='The selected report has no stored PDF to preview.';});view.className='btn ghost';
  const request=btn('Request defense questions',async()=>{
    const t=teams.find(x=>x.id===team.value),st=stage.value,f=file.files[0],pick=options.find(x=>x.key===source.value);
    if(!t||!stageIds.includes(st)||(!f&&!pick)){status.textContent='Choose a team, stage and submitted report.';return;}
    if(f&&(!/\.pdf$/i.test(f.name)||f.size>50*1024*1024)){status.textContent='Choose a PDF no larger than 50 MB.';return;}
    request.disabled=true;for(const n of [team,stage,source,file,view])n.disabled=true;
    status.textContent='Preparing the private request…';
    try{
      let path=pick?.path||'',name=pick?.name||'',text=pick?.text||'';
      if(f){name=f.name;text='';path=await storePdf(f);if(!path)throw Error('The submitted PDF could not be stored.');}
      if(!path&&text.trim().length<200)throw Error('The stored report does not contain usable text. Upload the submitted PDF instead.');
      const existing=ownRows().some(r=>r.team===t.id&&r.stage===st&&r.status==='pending'&&(path?r.pdf_path===path:!r.pdf_path&&r.source_id===pick?.key));
      if(existing)throw Error('Questions have already been requested for this submission.');
      const payload={team:t.id,stage:st,status:'pending',pdf_path:path,pdf_name:name,report_text:path?'':text,source_id:pick?.key||'',questions:[]};
      const {error}=await sb.from('defense_question_requests').insert({data:payload}).select('id').single();
      if(error)throw Error('The request was not saved. If you uploaded a PDF, it may have been stored privately; check the request list before retrying.');
      await fetchDefense();route();const x=document.getElementById('defense-feedback');if(x)x.textContent='Request saved. Questions will appear here for your review.';
    }catch(e){status.textContent=e.message;}
    finally{request.disabled=false;for(const n of [team,stage,source,file,view])n.disabled=false;}
  });
  status.id='defense-feedback';const bar=el('div');bar.className='toolbar';bar.append(view,request);
  for(const [label,node] of [['Team',team],['Stage',stage],['Stored submitted report',source],['Or upload the submitted PDF',file]]){const l=el('label',label);l.append(node);p.append(l);}
  p.append(reportNote,bar,status);refresh();
  const list=el('div');list.className='panel';list.append(el('h2','Question requests'));m.append(list);
  if(loadedDB!==DB){loadedDB=DB;const state=DB;list.append(el('p','Loading question requests…'));fetchDefense().then(()=>{if(DB===state&&list.isConnected)window.view_defense(m);});return;}
  const refreshList=btn('Refresh questions',async()=>{await fetchDefense();if(list.isConnected)window.view_defense(m);});refreshList.className='btn sm ghost';list.append(refreshList);
  const rows=ownRows().slice().reverse();if(DB.defense_load_error)list.append(el('p','Questions could not be loaded. Reload the portal and try again.'));else if(!rows.length)list.append(el('p','No defense-question requests yet.'));
  for(const r of rows){const card=el('details');card.className='panel';card.append(el('summary',`${teamName(r.team)} | Stage ${r.stage} | ${r.pdf_name||'Report'} | ${r.status==='questions-ready'?'Questions ready':r.status==='needs-report'?'Report needs attention':'Waiting for questions'}`));
    if(r.coverage_note)card.append(el('p',r.coverage_note));
    if(validQuestions(r)){const ol=el('ol');for(const q of r.questions){const li=el('li');li.append(el('strong',kinds[q.role]),el('p',q.question),el('small','Report reference: '+q.evidence));ol.append(li);}card.append(ol,btn('Copy questions',async()=>{try{await navigator.clipboard.writeText(copyText(r));status.textContent='Questions copied.';}catch{status.textContent='Clipboard unavailable. Select and copy the questions above.';}}));}
    else if(r.status==='questions-ready')card.append(el('p','This draft does not contain a valid set of 5–10 labeled questions.'));
    list.append(card);
  }
};
const navIndex=VIEWS.findIndex(x=>x[0]==='aieval');VIEWS.splice(navIndex<0?VIEWS.length:navIndex+1,0,['defense','Defense Questions','?']);
async function fetchDefense(){
  const state=DB;const {data,error}=await sb.from('defense_question_requests').select('id,data,created_at').order('created_at');if(DB!==state)return;DB.defense_request=error?[]:(data||[]).map(r=>({...r.data,id:r.id,created:r.created_at}));DB.defense_load_error=!!error;}
})();
