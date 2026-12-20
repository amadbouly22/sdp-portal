/* The same direct Open action for existing Evaluation Drafts and the new Requests tab. */
(()=>{
 const mode=new Set(['Supervisor evaluation (own team)','External evaluation (another team)']);
 const eligible=r=>r?.id&&r.team&&r.pdf_path&&r.file&&STAGES[r.stage]&&mode.has(r.mode)&&['pending','in-progress','draft-ready'].includes(r.status)&&(r.mode==='External evaluation (another team)'||['final','feedback'].includes(r.workspace_purpose))&&DB.team.find(t=>t.id===r.team)&&teamRole(DB.team.find(t=>t.id===r.team))===(r.mode==='External evaluation (another team)'?'External evaluator':'Supervisor (own team)');
 const original=openReq;let seq=0;window.sdpOpenRequestDetails=id=>{seq++;document.querySelector('#main [data-direct-state]')?.remove();return original(id);};window.addEventListener('hashchange',()=>{seq++;},true);
 const show=(origin,text)=>{if(!origin?.isConnected)return;let n=origin.querySelector('[data-direct-state]');if(!n){n=document.createElement('p');n.dataset.directState='';n.setAttribute('role','status');origin.prepend(n);}n.textContent=text;return n;};
 window.sdpDirectDraftOpen=async(id,fallback=()=>original(id))=>{
  const current=++seq,origin=document.querySelector('#main'),hash=location.hash;let r=DB.evalreq.find(x=>x.id===id);if(!eligible(r))return fallback();const marker=show(origin,'Checking for a ready private draft…');const epoch=sdpSessionEpoch;const currentView=()=>current===seq&&location.hash===hash&&sdpAuthorized&&sdpSessionEpoch===epoch&&marker?.isConnected;
  try{const [actual,row,version]=await Promise.all([sb.from('records').select('data').eq('id',id).eq('kind','evalreq').single(),sb.from('sdp_workspace_reviews').select('*').eq('request_id',id).maybeSingle(),sb.rpc('sdp_draft_review_version',{p_request:id})]);if(!currentView())return;
   if(actual.error||row.error||version.error||!version.data)throw Error('The saved review could not be verified.');const live={...actual.data?.data,id};if(!eligible(live)||await window.sdpEvaluationSourceRevision(live)!==await window.sdpEvaluationSourceRevision(r))throw Error('The report or rubric changed. Reload before opening a saved draft.');
   if(!currentView())return;
   const sources=live.workspace_purpose==='feedback'?[]:await window.sdpSavedDraftSources(live);if(!currentView())return;
   if(row.data?.source_tag&&row.data.source_tag!==version.data)throw Error('The saved working copy belongs to a different report or rubric version.');
   if(!row.data&&!sources.length){show(origin,'No ready draft is attached to this version.');return fallback();}
   show(origin,'Ready private draft found. Opening the evaluation form…');window.sdpOpenReadyInWorkspace(live,{row:row.data,sources,version:version.data});
  }catch(e){if(!currentView())return;show(origin,e.message+' Opening request details only.');return fallback();}
 };
 window.sdpAnnotateReadyRequests=async host=>{
  const entries=[];
  for(const b of host.querySelectorAll('button[data-open],button[onclick]')){const id=b.dataset.open||b.getAttribute('onclick')?.match(/^openReq\('([0-9a-f-]{36})'\)$/i)?.[1];const r=DB.evalreq.find(x=>x.id===id);if(eligible(r))entries.push([r,b]);}
  if(!entries.length)return;
  try{const refs=await Promise.all(entries.map(async ([r])=>({id:r.id,revision:await window.sdpEvaluationSourceRevision(r)})));const x=await sb.rpc('sdp_ready_draft_flags',{p_refs:refs});if(x.error)return;
   const ready=new Map((x.data||[]).map(y=>[y.id,y.official]));for(const [r,b] of entries){if(!b.isConnected||!ready.has(r.id)||b.nextElementSibling?.classList.contains('direct-ready'))continue;const n=document.createElement('span');n.className='chip direct-ready';const label=ready.get(r.id)?'Official evaluation saved':'Private draft ready';n.textContent=r.status==='pending'?label+' · original request still pending':label;b.after(n);}
  }catch{}
 };
 const aieval=window.view_aieval;window.view_aieval=m=>{aieval(m);void window.sdpAnnotateReadyRequests(m);};
 openReq=id=>void window.sdpDirectDraftOpen(id);
})();
