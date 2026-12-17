/* Owner-authored audience copies. No provider, notifier, upload, or student permission changes. */
(function(){
'use strict';
const T='sdp_audience_outputs', stages=new Set(['A','B','C','D','E','F']);
const roles={sup:['Supervisor (own team)','Supervisor evaluation (own team)'],ext:['External evaluator','External evaluation (another team)']};
const text=(v,n=5000)=>typeof v==='string'?v.trim().slice(0,n):'';
const questions=v=>Array.isArray(v)?v.slice(0,5).map(x=>text(x,700)).filter(Boolean):[];
const audience={guidance:[['report_fixes','What to fix in your report'],['project_priorities','Project priorities and next steps'],['arabic_summary','خلاصة ملاحظاتي للفريق']], 'examiner-notes':[['observations','General observations'],['gaps','Errors or omissions to address'],['risks','Risks to the remaining work']]};
function roleOf(s){const v=s.kind==='evaluation'?s.data.role:s.data.mode;return roles.sup.includes(v)?'sup':roles.ext.includes(v)?'ext':null;}
function context(s){if(!s?.id||!stages.has(s.data?.stage)||!s.data.team||!roleOf(s))return null;if(s.kind!=='evaluation'&&(s.kind!=='evalreq'||s.data.status!=='draft-ready'||!text(s.data.draft)))return null;return {id:s.id,role:roleOf(s),team:s.data.team,stage:s.data.stage,kind:s.kind,revision:s.updated_at};}
function shareModel(lane,meta,x){
 if(!Object.hasOwn(audience,lane))throw Error('Private reviewer material cannot go to the student export.');
 const sections=audience[lane].map(([key,title])=>({title,body:text(x[key]),rtl:key==='arabic_summary'}));
 const practice=lane==='guidance'?questions(x.practice_questions):[];
 if(sections.some(s=>!s.body)||(lane==='guidance'&&(practice.length!==5||new Set(practice).size!==5)))throw Error(lane==='guidance'?'Complete the three guidance fields and five distinct practice questions.':'Complete the three general-feedback fields.');
 if(lane==='guidance'){const close=sections.pop();sections.push({title:'Five likely committee questions for practice',body:practice.map((q,i)=>(i+1)+'. '+q).join('\n'),intro:'Practice prompts, not confirmed committee questions.'},close);}
 return {title:lane==='guidance'?'Supervisor guidance':'Examiner feedback',team:text(meta.team,220),stage:text(meta.stage,120),sections};
}
async function hex(s){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');}
function sameRubricEvidence(a,b){
 const norm=x=>String(x??'').trim().replace(/\s+/gu,' ');
 const points=p=>p.criteria.map(c=>[c.criterion,c.score,norm(c.comment)]);
 return JSON.stringify(points(a))===JSON.stringify(points(b))&&norm(a.summary)===norm(b.summary);
}
async function preparedBundle(target,source,model,meta){
 const d=source?.data, packet=d?.audience_suggestion_v1, base=context(source), ctx=context(target);
 if(!packet||!base||!ctx||source.kind!=='evalreq'||base.team!==ctx.team||base.stage!==ctx.stage||base.role!==ctx.role||packet.request_id!==base.id||packet.team!==base.team||packet.stage!==base.stage||packet.role!==base.role)return null;
 if(target.kind==='evaluation'&&(target.data.from_suggestion!==base.id||!sameRubricEvidence(model,parseReport(privateInput(source).r,d.draft))))return null;
 if(target.kind==='evalreq'&&target.id!==source.id)return null;
 if(typeof d.draft!=='string'||typeof d.report_text!=='string'||!d.draft.trim()||!d.report_text.trim())return null;
 if(packet.pdf_path!==(d.pdf_path||'')||packet.pdf_sha!==(d.pdf_sha||'')||packet.draft_sha256!==await hex(d.draft)||packet.report_text_sha256!==await hex(d.report_text))return null;
 const lane=ctx.role==='sup'?'guidance':'examiner-notes';
 const share=Object.fromEntries(audience[lane].map(([k])=>[k,text(packet.student_copy?.[k])]));
 if(ctx.role==='sup')share.practice_questions=questions(packet.student_copy?.practice_questions);
 let safeShare=null;try{shareModel(lane,meta,share);safeShare=share;}catch{}
 const raw=packet.private_review||{};const why=Object.fromEntries(model.criteria.filter(c=>c.score!==null&&c.score<10&&text(raw.why_not_higher?.[c.criterion],2500)).map(c=>[c.criterion,text(raw.why_not_higher[c.criterion],2500)]));
 const ex=ctx.role==='ext'?questions(raw.examiner_questions):[];
 const qs=ex.length===5&&new Set(ex).size===5?ex:[];
 return safeShare||Object.keys(why).length||qs.length?{share:safeShare,private:{why_not_higher:why,examiner_questions:qs}}:null;
}
async function shareDocx(model){
 await loadScript(DOCX_URL); const d=window.docx;
 const p=(value,o={})=>new d.Paragraph({bidirectional:!!o.rtl,alignment:d.AlignmentType.LEFT,keepNext:!!o.keep,spacing:{after:o.after??130,before:o.before??0},children:[new d.TextRun({text:value,bold:!!o.bold,boldComplexScript:!!o.bold,rightToLeft:!!o.rtl,font:o.rtl?'Arial':'Calibri',size:o.size??24,sizeComplexScript:o.size??24,color:o.color??'251F21'})]});
 const out=[p(model.title,{size:54,bold:true,color:'235B4F',keep:true}),p(model.team+' | '+model.stage,{size:22,color:'585254',after:255})];
 for(const s of model.sections){out.push(p(s.title,{bold:true,rtl:s.rtl,keep:true,size:31,before:170,color:'235B4F'}));if(s.intro)out.push(p(s.intro,{color:'585254',keep:true,size:21}));for(const line of s.body.split(/\r?\n/))out.push(p(line,{rtl:s.rtl,size:s.rtl?28:24}));}
 return d.Packer.toBlob(new d.Document({title:model.title,sections:[{properties:{page:{size:{width:11906,height:16838},margin:{top:1100,bottom:1100,left:1150,right:1150}}},children:out}]}));
}
function privateSections(model,values,role){
 const why=values.why_not_higher||{};const appendix=[];
 for(const c of model.criteria){if(c.score==null)continue;const v=text(why[c.criterion],2500);if(v)appendix.push({title:c.criterion+' | '+c.score+'/10',text:'Why not higher: '+v});}
 if(role==='ext'&&questions(values.examiner_questions).length===5)appendix.push({title:'Examiner questions | Owner only',text:questions(values.examiner_questions).map((q,i)=>(i+1)+'. '+q).join('\n')});
 return appendix;
}
if(typeof module==='object')module.exports={shareModel,shareDocx,privateSections,context,preparedBundle,sameRubricEvidence};
if(typeof window==='undefined'||typeof DB==='undefined')return;
const el=(t,s)=>{const n=document.createElement(t);if(s)n.textContent=s;return n;};
function btn(label,handler){const n=el('button',label);n.type='button';n.className='btn sm';n.onclick=handler;return n;}
function addField(parent,title,value,{rtl=false,max=5000,rows=3}={}){
 const label=el('label',title), input=el('textarea');input.value=typeof value==='string'?value:'';input.maxLength=max;input.rows=rows;input.dir=rtl?'rtl':'auto';input.style.display='block';input.style.width='100%';input.style.margin='4px 0 12px';label.append(input);parent.append(label);return input;
}
function getSource(id){return sb.from('records').select('id,kind,updated_at,data').eq('id',id).maybeSingle();}
async function fetchEligible(id){const {data,error}=await getSource(id);if(error)throw Error('Could not verify the saved evaluation or request.');const ctx=context(data);if(!ctx)throw Error('Open a saved evaluation or a completed draft first.');return {ctx,record:data};}
function privateInput(record){const a=record.data,isEval=record.kind==='evaluation';return {r:isEval?{team:a.team,stage:a.stage,mode:a.role,status:'Committed evaluation',form:a}:{team:a.team,stage:a.stage,mode:a.mode,status:a.status,file:a.pdf_name||a.file,notes:a.notes},draft:isEval?'':a.draft};}
function buildUI(parent,id){
 const box=el('section');box.className='panel';box.dataset.audiencePanel='1';box.append(el('h2','Report copies by audience'));
 box.append(el('p','Keep the full evaluation private. Prepare a separate student copy from the fields you approve here. Nothing is sent automatically.'));
 const s=el('p');s.className='hint';s.setAttribute('role','status');box.append(s);parent.append(box);
 if(!id){s.textContent='Open a saved evaluation or open the exact completed request under Evaluation Drafts.';return;}
 const open=btn('Open report copy editor',async()=>{
  open.disabled=true;s.textContent='Checking evaluation…';
  try{
   const {ctx,record}=await fetchEligible(id);const shareLane=ctx.role==='sup'?'guidance':'examiner-notes';
   const {data,error}=await sb.from(T).select('lane,body,revision,source_revision').eq('source_id',id).in('lane',[shareLane,'private-review']);if(error)throw Error('The owner-only output store is unavailable.');if(!box.isConnected)return;
   const entries=Object.fromEntries((data||[]).map(a=>[a.lane,a]));const current=x=>!x||x.source_revision===ctx.revision;const meta={team:teamName(ctx.team),stage:STAGES[ctx.stage].name};
   const display=(node,str)=>node.textContent=str;const pair=privateInput(record), model=parseReport(pair.r,pair.draft);
   let packet=null, preparationSource=null;
   try{let source=record;if(ctx.kind==='evaluation'){const id=record.data.from_suggestion;source=id?(await fetchEligible(id)).record:null;}packet=await preparedBundle(record,source,model,meta);if(packet&&source?.id!==id)preparationSource={id:source.id,revision:source.updated_at};}catch{}
   if(!box.isConnected)return;
   const preparedStudent=packet?.share,preparedPrivate=packet?.private;
   display(s,meta.team+' | '+meta.stage+' | '+(ctx.role==='sup'?'Supervisor':'External examiner')+' | '+(ctx.kind==='evaluation'?'Saved evaluation':'Review draft'));
   const safebox=el('section');safebox.className='panel';safebox.append(el('h3',ctx.role==='sup'?'Student copy • Supervisor guidance':'Student copy • External examiner feedback'));
   safebox.append(el('p',ctx.role==='sup'?'Address the team directly. Give report and project fixes, a short Arabic closing, and five questions they can use to practise.':'Give general observations, omissions and risks. This copy does not include grades or examiner questions.'));
   const sh=(entries[shareLane]?.body)||preparedStudent||{}; const sf={};for(const [k,label] of audience[shareLane])sf[k]=addField(safebox,label,sh[k],{rtl:k==='arabic_summary'});
   const sv=ctx.role==='sup'?Array.from({length:5},(_,i)=>addField(safebox,'Committee practice question '+(i+1),sh.practice_questions?.[i],{rows:2,max:700})):[];
   const safeData=()=>Object.fromEntries([...Object.entries(sf).map(([k,v])=>[k,text(v.value)]),...(ctx.role==='sup'?[['practice_questions',sv.map(x=>text(x.value,700))]]:[])]);
   const shareMsg=el('p');shareMsg.setAttribute('role','status');const sharePreview=el('div');sharePreview.hidden=true;sharePreview.style.whiteSpace='pre-wrap';
   function setSharePreview(){const m=shareModel(shareLane,meta,safeData());sharePreview.replaceChildren(el('h4',m.title));for(const sc of m.sections){const h=el('strong',sc.title),body=el('p',(sc.intro?sc.intro+'\n':'')+sc.body);if(sc.rtl){h.dir='rtl';body.dir='rtl';}sharePreview.append(h,body);}sharePreview.hidden=false;return m;}
   const privateBox=el('section');privateBox.className='panel';privateBox.append(el('h3','Full private evaluation and reviewer notes'),el('p','The existing detailed export remains available. Add a reason for not scoring higher only when supported by the evidence. Empty fields do not create an explanation.'));
   const pv=entries['private-review']?.body||preparedPrivate||{}, whyFields=[];
   const why=el('details');why.append(el('summary','Why not higher: optional notes for scored criteria'));
   for(const c of model.criteria){if(c.score===null||c.score>=10)continue;whyFields.push([c.criterion,addField(why,c.criterion+' ('+c.score+'/10)',pv.why_not_higher?.[c.criterion],{max:2500,rows:2})]);}
   if(!whyFields.length)why.append(el('p','No scored criteria in this evaluation.'));
   privateBox.append(why);
   const exFields=[];if(ctx.role==='ext'){const d=el('details');d.append(el('summary','Five examiner questions | Owner only'),el('p','These never appear in the student copy. Leave all blank or enter five distinct questions.'));for(let i=0;i<5;i++)exFields.push(addField(d,'Private examiner question '+(i+1),pv.examiner_questions?.[i],{rows:2,max:700}));privateBox.append(d);}
   const privateData=()=>{const qs=questions(exFields.map(x=>x.value));if(qs.length&& (qs.length!==5||new Set(qs).size!==5))throw Error('Leave the examiner questions blank or enter five distinct questions.');return {why_not_higher:Object.fromEntries(whyFields.map(([k,v])=>[k,text(v.value,2500)]).filter(([,v])=>v)),examiner_questions:qs};};
   const privateMsg=el('p');privateMsg.setAttribute('role','status');
   const wrap=(m,fn)=>async e=>{const b=e.currentTarget;b.disabled=true;display(m,'Working…');try{await fn();}catch(e){display(m,e?.message||'Could not complete this action.');}finally{b.disabled=false;}};
   async function sameSource(){const {ctx:c}=await fetchEligible(id);if(JSON.stringify(c)!==JSON.stringify(ctx))throw Error('The source evaluation changed. Close and reopen before editing or exporting.');if(preparationSource){const {ctx:from}=await fetchEligible(preparationSource.id);if(from.revision!==preparationSource.revision)throw Error('The originating review draft changed. Close and reopen before editing or exporting.');}}
   async function persist(lane,body){await sameSource();const old=entries[lane], newRow={body,source_revision:ctx.revision,revision:crypto.randomUUID()};
    const query=old?sb.from(T).update(newRow).eq('source_id',id).eq('lane',lane).eq('revision',old.revision):sb.from(T).insert({...newRow,source_id:id,lane});
    const {data,error}=await query.select('lane,revision,source_revision').maybeSingle();if(error||!data)throw Error('Not saved. Reopen to check whether this copy was edited elsewhere.');entries[lane]=data;
   }
   const revisionNotice=(lane,node)=>{if(!current(entries[lane]))node.textContent='This copy was saved for an older revision. Review the current evaluation, update the text and save again before downloading.';};
   safebox.append(btn('Preview student copy',wrap(shareMsg,async()=>{setSharePreview();display(shareMsg,'Preview contains only these student-copy fields.');})),document.createTextNode(' '),btn('Save student copy privately',wrap(shareMsg,async()=>{setSharePreview();if(!current(entries[shareLane])&&!confirm('Save this reviewed text for the current evaluation revision?')){display(shareMsg,'Not saved.');return;}await persist(shareLane,safeData());display(shareMsg,'Saved privately. Nothing sent.');})),document.createTextNode(' '),btn('Download student Word',wrap(shareMsg,async()=>{
     if(!current(entries[shareLane]))throw Error('Review and save the current revision before downloading.');const m=setSharePreview();await sameSource();const blob=await shareDocx(m);if(!box.isConnected)return;dlBlob('student-'+shareLane+'-stage-'+ctx.stage+'.docx',blob);display(shareMsg,'Downloaded. Review the file before sharing it yourself.');})),shareMsg,sharePreview);
   privateBox.append(btn('Save private reviewer notes',wrap(privateMsg,async()=>{if(!current(entries['private-review'])&&!confirm('Save these reviewed notes for the current evaluation revision?')){display(privateMsg,'Not saved.');return;}await persist('private-review',privateData());display(privateMsg,'Saved privately. Nothing sent.');})),document.createTextNode(' '),btn('Download full private Word',wrap(privateMsg,async()=>{
    if(!current(entries['private-review']))throw Error('Review and save these notes for the current revision before downloading.');await sameSource();const result=await exportDocx(pair.r,pair.draft,privateSections(model,privateData(),ctx.role));if(!box.isConnected)return;dlBlob('private-'+result.name,result.blob);display(privateMsg,'Private report downloaded. Do not share this copy.');})),privateMsg);
   if(preparedStudent&&!entries[shareLane]){const note=el('p','Prepared from this review draft. Check the wording, then download or save. Nothing is sent automatically.');note.className='hint';safebox.insertBefore(note,safebox.children[2]);}
   if(preparedPrivate&&!entries['private-review']&&(Object.keys(preparedPrivate.why_not_higher).length||preparedPrivate.examiner_questions.length)){const note=el('p','Supported reviewer notes are prefilled for review. They never enter the student copy.');note.className='hint';privateBox.insertBefore(note,why);}
   box.append(safebox,privateBox);revisionNotice(shareLane,shareMsg);revisionNotice('private-review',privateMsg);open.remove();
  }catch(e){s.textContent=e.message||'Could not open report copies.';open.disabled=false;}
 });box.append(open);
}
function labelPrivate(host){for(const [q,label] of [['#docxev','Full private Word'],['#xlsxev','Private Excel'],['#csvev','Private CSV'],['[data-x="docx"]','Full private Word'],['[data-x="xlsx"]','Private Excel'],['[data-x="csv"]','Private CSV']]){const b=host.querySelector(q);if(b)b.textContent=label;}}
const ev=window.view_evals;window.view_evals=function(m){ev(m);if(!m.querySelector('#docxev'))return;labelPrivate(m);const candidates=(DB.evaluation||[]).filter(r=>r.team===EV.team&&r.stage===EV.stage&&r.role===EV.role);const id=candidates.length===1?candidates[0].id:null;buildUI(m,id);};
const req=openReq;openReq=function(id){req(id);const r=(DB.evalreq||[]).find(x=>x.id===id);const host=document.getElementById('mbox');if(host&&r?.draft&&r.status==='draft-ready'&&stages.has(r.stage)&&roles.sup.concat(roles.ext).includes(r.mode)){labelPrivate(host);const slot=el('div');host.prepend(slot);buildUI(slot,r.id);}};
})();
