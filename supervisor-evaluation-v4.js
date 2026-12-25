/* Final Report advisor form. Optional owner-private comment save; no grade writes or submission. */
(function(){
'use strict';
const SUP='Supervisor (own team)', MODE='Supervisor evaluation (own team)';
const closingTable='sdp_supervisor_closing_comments';
const closingRequests=Object.freeze({
 '2fdb4a63-5a9e-4a8e-b6ac-1bbc6e567864':'fd5f2332-56a3-4d85-8119-65c64aa3566e',
 '233a9f0c-78e2-466b-a8d3-aaa25fc39eda':'037cc080-ae3f-45dd-ac4c-987ada5a1409'
});
const criteria=[
 ['Effective Written Communication','Term 2 Final Report','Organization and professional writing; useful visuals; credible and correctly cited sources.'],
 ['Effective Team Interaction','Appendix B','Assigned duties and quality; attendance and active contribution; clear minutes, decisions and action items.'],
 ['Use of Project Management Technique','Appendix C','Scope and deliverables; dated priorities and individual owners; risks and mitigation; use of project management software.']
];
const bands='9–10 Exemplary · 7–8 Satisfactory · 5–6 Developing · 2–4 Unsatisfactory · 0–1 Unacceptable';
function eligibleView(ev,t,role){return Boolean(ev?.stage==='F'&&ev.role===SUP&&t?.id===ev.team&&/^Term\s*2$/i.test(String(t.term||'').trim())&&role===SUP);}
function sourceOf(rows,team){
 const scope=(rows||[]).filter(r=>r.kind==='evalreq'&&r.data?.team===team&&r.data.stage==='F'&&r.data.mode===MODE);
 const completed=scope.filter(r=>['draft-ready','accepted'].includes(r.data.status)&&r.data.draft?.trim());
 if(!completed.length)return {error:'No completed supervisor Final Report draft for this exact team record.'};
 if(completed.length!==1)return {error:'More than one completed supervisor report request matches this team. Check the version in Evaluation Drafts before preparing comments.'};
 const r=completed[0], d=r.data;
 if(scope.some(x=>x.id!==r.id&&x.data.status==='pending'&&x.data.pdf_sha!==d.pdf_sha))return {error:'A pending supervisor request may be for a different report version. Check Evaluation Drafts first.'};
 if(!r.id||!r.updated_at||!d.pdf_path||!d.pdf_name||!/^([0-9a-f]{64})$/i.test(d.pdf_sha||'')||typeof d.report_text!=='string'||d.report_text.trim().length<400)return {error:'The source PDF or its extracted report text cannot be matched. Review the report in Evaluation Drafts first.'};
 return {record:r};
}
function evidence(text){
 const lines=String(text||'').normalize('NFKC').replace(/\u00ad/g,'').split(/\r?\n/).map(l=>l.replace(/\s+/g,' ').trim());
 let b=-1,c=-1,end=lines.length;
 for(let i=0;i<lines.length;i++){
  if(/^appendix\s*[-–—:]*\s*b\s*[:.\-–—]+\s*effective team interactions?\b/i.test(lines[i]))b=i;
  if(/^appendix\s*[-–—:]*\s*c\s*[:.\-–—]+\s*use of project management\b/i.test(lines[i])&&i>b)c=i;
  if(c>=0&&/^appendix\s*[-–—:]*\s*d\s*[:.\-–—]/i.test(lines[i])){end=i;break;}
 }
 const B=b>=0?lines.slice(b+1,c>b?c:end):[];
 const C=c>=0?lines.slice(c+1,end):[];
 const core=lines.slice(0,b>=0?b:lines.length).join('\n');
 const minutes=B.filter(s=>/^attendees\s*:/i.test(s)).length;
 const decisions=B.some(s=>/^decisions taken\s*:/i.test(s))&&B.some(s=>/^(?:actions to do|action items)\b/i.test(s));
 const schedule=C.some(s=>/(?:gantt\s*chart|task[s,].{0,40}timeline)/i.test(s));
 const assigned=C.some(s=>/(?:\bowners?\b|\bassigned\b|responsibilities)/i.test(s));
 const dependencies=C.some(s=>/(?:dependenc|depends on)/i.test(s));
 const reportsVerdicts=/\b(?:verdict table|assessment of (?:the )?specifications|requirement-by-requirement)\b/i.test(core);
 return {b:b>=0,c:c>=0,minutes,decisions,schedule,assigned,dependencies,reportsVerdicts};
}
function makeComment(e){
 if(!(e.b||e.c||e.reportsVerdicts))return '';
 const a=[e.reportsVerdicts?'The report assesses the project requirements. The final verdict should clearly separate results supported by tests from requirements that remain unverified.':'The final report would be stronger if each conclusion pointed to the test or observation that supports it and clearly stated which requirements remain open.'];
 if(e.b&&e.decisions)a.push('The meeting records document decisions and follow-up actions. The next step is to record who owns each remaining action, when it is due and when it is complete.');
 else if(e.b)a.push('The meeting records would be more useful if they consistently connected decisions to follow-up actions, owners and deadlines.');
 if(e.schedule&&e.assigned)a.push(e.dependencies?'The project plan documents responsibilities, dates and dependencies. Applying that same approach to remaining tests, with a named lead and a pass criterion, would make the outstanding work easier to track.':'The project plan documents dates and responsibilities. It would be stronger with clear dependencies and acceptance criteria for the remaining work.');
 else if(e.c)a.push('The project plan would be stronger with a dated list of outstanding tasks, one owner for each and a clear measure of completion.');
 return a.join('\n\n');
}
const commentStamp=r=>JSON.stringify([r.id,r.updated_at,r.data.pdf_path,r.data.pdf_sha]);
if(typeof module==='object')module.exports={criteria,eligibleView,sourceOf,evidence,makeComment,commentStamp};
if(typeof window==='undefined'||typeof window.view_evals!=='function')return;
const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
const action=(label,run)=>{const b=el('button',label);b.className='btn sm';b.type='button';b.addEventListener('click',run);return b;};
async function checkLive(id){
 const {data:{session}}=await sb.auth.getSession();
 const owner=session?.user?.id;if(!owner)throw Error('Sign in as the owner to read your report.');
 const sel='id,kind,updated_at,data';
 const [t,r]=await Promise.all([
  sb.from('records').select(sel).eq('owner',owner).eq('kind','team').eq('id',id).maybeSingle(),
  sb.from('records').select(sel).eq('owner',owner).eq('kind','evalreq').eq('data->>team',id).eq('data->>stage','F').eq('data->>mode',MODE)
 ]);
 if(t.error||r.error)throw Error('Could not verify this team and its report. No text was prepared.');
 const team=t.data?{...t.data.data,id:t.data.id}:null;
 if(!eligibleView(EV,team,teamRole(team)))throw Error('This panel is only for your own Term 2 team in Final Report.');
 const pick=sourceOf(r.data,id);if(!pick.record)throw Error(pick.error);
 return pick.record;
}
const original=window.view_evals;
window.view_evals=function(main){
 const result=original(main), id=EV.team, team=(DB.team||[]).find(t=>t.id===id);
 if(!eligibleView(EV,team,teamRole(team))||!main.querySelector('#docxev'))return result;
 const box=el('section');box.className='panel';box.dataset.supervisorEvaluation='1';
 const closingId=Object.hasOwn(closingRequests,id)?closingRequests[id]:null;
 box.append(el('h2','Supervisor Evaluation · Term 2 advisor draft'),el('p','Separate from the 15-criterion Final Report. Prepare a closing comment for students and the committee from the matched report. Choose member ratings yourself. Ratings are not saved and nothing is sent or submitted.'));
 const scale=el('p',bands);scale.className='hint';box.append(scale);
 const details=el('details');details.append(el('summary','Member ratings · 3 criteria × 3 members'));
 const marks=[];
 for(const [name,src,desc] of criteria){
  const g=el('fieldset');g.append(el('legend',name),el('p','Evidence: '+src+'. '+desc));
  const row=el('div');row.style.cssText='display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px';
  for(let i=1;i<=3;i++){
   const l=el('label','M'+i+' '), s=el('select');s.setAttribute('aria-label',name+' M'+i);
   for(const [v,label] of [['','Not rated'],['NA','NA (not applicable)'],...Array.from({length:11},(_,i)=>[String(i),String(i)])]){const o=el('option',label);o.value=v;s.append(o);}
   s.style.cssText='width:100%;min-width:0;margin:3px 0 6px';l.append(s);row.append(l);marks.push(s);
  }
  g.append(row); details.append(g);
 }
 details.append(el('p','Use the report’s member labels and your direct evidence. Do not infer a member’s work or attendance from team-level report content or from an attendee list. Blank is not NA. Ratings here clear when you leave this view.'));
 box.append(details);
 const status=el('p');status.setAttribute('role','status');const srcLabel=el('p');srcLabel.className='hint';
 const label=el('label','Closing comment for students and the committee (optional)'), draft=el('textarea');draft.rows=6;draft.style.width='100%';draft.maxLength=5000;label.append(draft);
 let stamp=null, last='', hasSource=false;
 const sourceCurrent=()=>box.isConnected&&EV.team===id&&EV.stage==='F'&&EV.role===SUP;
 const prepare=action('Prepare closing comment',async()=>{
  if(draft.value.trim()&&draft.value!==last){status.textContent='Keep your edited comment. To regenerate, first copy or clear the current text.';return;}
  prepare.disabled=true;status.textContent='Checking the exact supervisor report…';
  try{const r=await checkLive(id);if(!sourceCurrent())return;
   if(draft.value.trim()&&draft.value!==last){status.textContent='Your comment changed during preparation. Kept your edits.';return;}
   stamp=commentStamp(r);hasSource=true;srcLabel.textContent='Source: '+r.data.pdf_name+' (matched supervisor Final Report request).';
   last=makeComment(evidence(r.data.report_text));draft.value=last;draft.dispatchEvent(new Event('input'));
   status.textContent=last?'Review the closing comment for both audiences and add relevant evidence. No member ratings were filled.':'The report section structure could not be verified. Write the comment after checking the report. No member ratings were filled.';
  }catch(e){if(sourceCurrent()){if(!hasSource)srcLabel.textContent='';status.textContent=e?.message||'The source could not be checked.';}}
  finally{prepare.disabled=false;}
 });
 function setupCopy(full){
  const button=action(full?'Copy private form draft':'Copy closing comment',async()=>{
   if(!full&&!draft.value.trim()){status.textContent='There are no comments to copy.';return;}
   button.disabled=true;try{
    if(hasSource){const r=await checkLive(id);if(!sourceCurrent())return;if(stamp!==commentStamp(r))throw Error('The report changed. Keep your text for reference and reopen the panel before copying it as a current draft.');}
    if(!sourceCurrent())return;
    const text=full?['Term 2 Supervisor Evaluation (private working draft)',teamName(id),'',...criteria.map(([name],i)=>name+': '+marks.slice(i*3,i*3+3).map((s,j)=>'M'+(j+1)+' '+(s.value||'not rated')).join(' | ')),'','Comments:',draft.value.trim()].join('\n'):draft.value.trim();
    await navigator.clipboard.writeText(text);status.textContent=(full?'Form draft':'Comments')+' copied. Nothing submitted.';
   }catch(e){if(sourceCurrent())status.textContent=e?.message||'Could not copy. You can select the text manually.';}finally{button.disabled=false;}
  }); return button;
 }
 box.append(prepare,document.createTextNode(' '),setupCopy(false),document.createTextNode(' '),setupCopy(true),status,srcLabel,label);
 if(closingId){
  let revision=null, savedValue='', loaded=false, busy=false;
  const note=el('p','Private save is for the closing comment only. Only you can view it in this portal. It is not sent, exported or added to a grade.');
  note.className='hint';
  const checkExact=async()=>{const source=await checkLive(id);if(source.id!==closingId)throw Error('The selected report is not the approved closing-comment source.');return source;};
  const save=action('Save closing comment privately',async()=>{
   if(!sourceCurrent()||!loaded||busy||!draft.value.trim()||draft.value===savedValue)return;
   const pending=draft.value;
   busy=true;sync();status.textContent='Checking source before private save…';
   try{
    const r=await checkExact();if(!sourceCurrent())return;
    if(hasSource&&stamp!==commentStamp(r))throw Error('The report changed. Reopen this panel before saving.');
    if(draft.value!==pending)throw Error('The comment changed while checking. Review it and save again.');
    const write=revision?
      sb.from(closingTable).update({comment_text:pending,revision:crypto.randomUUID()}).eq('request_id',closingId).eq('revision',revision):
      sb.from(closingTable).insert({request_id:closingId,comment_text:pending});
    const {data,error}=await write.select('revision,comment_text').maybeSingle();
    if(!sourceCurrent())return;
    if(error||!data||data.comment_text!==pending){loaded=false;throw Error('Could not confirm the save. Copy your draft, reopen the panel to check the saved version, then retry if needed.');}
    revision=data.revision;savedValue=data.comment_text;
    status.textContent='Closing comment saved privately. Nothing sent or submitted.';
   }catch(e){if(sourceCurrent())status.textContent=e?.message||'The save could not be confirmed.';}
   finally{busy=false;sync();}
  });
  const sync=()=>{save.disabled=!(loaded&&!busy&&draft.value.trim()&&draft.value!==savedValue);};
  draft.addEventListener('input',sync);
  box.append(note,save);sync();
  draft.readOnly=true;prepare.disabled=true;
  status.textContent='Checking for your saved private closing comment…';
  (async()=>{
   try{
    const r=await checkExact();if(!sourceCurrent())return;
    const {data,error}=await sb.from(closingTable).select('revision,comment_text').eq('request_id',closingId).maybeSingle();
    if(!sourceCurrent())return;
    if(error)throw Error('Unable to load private comments. Reopen this panel before trying to save.');
    stamp=commentStamp(r);hasSource=true;srcLabel.textContent='Source: '+r.data.pdf_name+' (matched supervisor Final Report request).';
    revision=data?.revision??null;savedValue=data?.comment_text??'';draft.value=savedValue;
    loaded=true;status.textContent=data?'Saved private closing comment loaded.':'No private closing comment has been saved for this report.';
   }catch(e){if(sourceCurrent())status.textContent=e?.message||'Unable to load the private comment.';}
   finally{draft.readOnly=false;prepare.disabled=false;sync();}
  })();
 }
 const header=main.querySelector('#et')?.closest('.panel');if(header)header.after(box);else main.append(box);
 return result;
};
})();
