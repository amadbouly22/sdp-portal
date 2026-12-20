// Word / Excel / CSV export of an evaluation report (client-side, free libraries loaded on demand)
const DOCX_URL='https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js';
const EXCEL_URL='https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
function dlBlob(name,blob){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
// ---- turn a draft (plain text) into a structured report
function parseReport(r,draft){
  const stage=r.stage,S=STAGES[stage];
  const lines=String(draft||'').split(/\r?\n/);
  const heads=['OVERALL IMPRESSION','SECTION TABLE','FATAL FLAWS','PRIORITIZED ACTIONS','SUGGESTED REWRITES','NOT CHECKED'];
  const out={intro:[],blocks:{},table:[],scores:[],summary:''};let cur='intro', active=null;
  lines.forEach(l=>{
    const t=l.trim();
    if(/^SCORE\s*\|/i.test(t)){const p=t.split('|').map(x=>x.trim());if(p.length>=4){active={criterion:p[1],score:scoreNumber(p[2]),comment:p.slice(3).join(' | ')};out.scores.push(active);}return}
    if(/^SUMMARY\s*\|/i.test(t)){out.summary=t.replace(/^SUMMARY\s*\|\s*/i,'');active='summary';return}
    const heading=t.replace(/^#{1,6}\s*|^\*\*|\*\*$/g,'').replace(/^\d+[.)]\s*/, '').replace(/:$/, '').toUpperCase();
    if(/^FORM SCORES/.test(heading)){cur='skip';active=null;return}
    const h=heads.find(x=>heading===x||t.startsWith(x+' ')&&t.toUpperCase()===t);
    if(h){cur=h;out.blocks[cur]=[];active=null;return}
    if(active){if(t){if(active==='summary')out.summary+=(out.summary?'\n':'')+l;else active.comment+=(active.comment?'\n':'')+l;}return}
    if(cur==='SECTION TABLE'){const p=t.replace(/^\|\s*|\s*\|$/g,'').split(/\s*\|\s*/);if(/^[: -]+$/.test(p[0]||''))return;if(p.length===5&&!/^Section$/i.test(p[0])){out.table.push(p)}else if(t&&!/^\|?\s*Section\s*\|/i.test(t)&&out.table.length){out.table[out.table.length-1][4]+=' '+t}return}
    if(cur==='intro'){if(t)out.intro.push(t);return}
    if(cur==='skip')return;
    out.blocks[cur].push(l);
  });
  Object.keys(out.blocks).forEach(k=>{out.blocks[k]=out.blocks[k].join('\n').trim()});
  // criteria rows from the form rubric
  out.criteria=[];
  const bandFor=n=>n==null?'Not scored':(typeof BANDS==='function'?BANDS(n):n>=9?'Exemplary (9-10)':n>=7?'Satisfactory (7-8)':n>=5?'Developing (5-6)':n>=2?'Unsatisfactory (2-4)':'Unacceptable (0-1)');
  const used=new Set();
  if(S&&r.team){S.g.forEach((g,gi)=>g[2].forEach((c,ci)=>{const entry=out.scores.find(x=>key(x.criterion)===key(c));if(entry)used.add(entry);const score=r.form?scoreNumber(r.form.scores?.[gi]?.[ci]):entry?.score??null;const comment=r.form?String(r.form.comments?.[gi]?.[ci]??''):entry?.comment||'';out.criteria.push({group:g[0],max:g[1],n:g[2].length,criterion:c,criterionAr:r.form?.comments_ar?window.workspaceArabic?.(DB.evalreq.find(x=>x.id===r.form.source_request)||r,c,gi,ci)||'':'',score,comment,commentAr:r.form?.comments_ar?.[gi]?.[ci]||'',na:/^External/.test(r.mode||'')&&/^Advisor:/i.test(c),band:bandFor(score)});}));}
  if(!r.form)out.scores.filter(x=>!used.has(x)).forEach(x=>out.criteria.push({...x,group:'Additional entries in draft',max:null,n:1,band:bandFor(x.score)}));
  if(r.form){out.summary=String(r.form.summary??'');out.summaryAr=String(r.form.summary_ar??'');}out.complete=out.criteria.some(x=>!x.na)&&out.criteria.every(x=>x.na||x.score!==null);const counts=new Map();for(const c of out.criteria)if(!c.na)counts.set(c.group,(counts.get(c.group)||0)+1);for(const c of out.criteria)if(counts.has(c.group))c.n=counts.get(c.group);out.apMax=[...new Map(out.criteria.filter(c=>!c.na&&c.max!=null).map(c=>[c.group,c.max])).values()].reduce((a,b)=>a+Number(b),0);
  out.notes=String(r.notes??'');out.missing=out.criteria.filter(c=>c.score!==null&&!c.comment.trim()).length;
  out.overview=out.blocks['OVERALL IMPRESSION']||(out.criteria.length?`${out.criteria.filter(c=>c.score!==null).length} of ${out.criteria.length} criteria scored. ${out.missing?out.missing+' scored criteria have no recorded justification.':'See the criterion table for recorded evidence and comments.'}`:'');
  return out;
}
function key(s){return String(s).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function scoreNumber(v){if(v==null||String(v).trim()==='')return null;const n=Number(v);return Number.isFinite(n)&&n>=0&&n<=10?n:null;}
function recordedJustification(c){return c.comment.trim()?c.comment:c.score===null?'No comment recorded.':'No justification recorded for this score.';}
function weighted(c){return c.na||c.score==null||c.max==null?null:+(c.score/10*c.max/c.n).toFixed(2)}
const displayAr=n=>String(n).replace(/\d/g,x=>'٠١٢٣٤٥٦٧٨٩'[+x]);
function reportMeta(r){return {team:r.team?teamName(r.team):(r.title||'-'),stage:r.stage&&r.stage!=='-'?(STAGES[r.stage]?STAGES[r.stage].name:r.stage):'-',mode:r.mode||'-',status:r.status||'Draft',date:new Date().toISOString().slice(0,10),file:r.file||''}}
function fname(r,ext){return 'evaluation-'+(r.team?(DB.team.find(t=>t.id===r.team)||{no:'x'}).no:'report')+'-stage'+(r.stage||'')+'.'+ext}
// ---- Word
async function exportDocx(r,draft,privateAppendix){
  await loadScript(DOCX_URL);const D=window.docx;const P=parseReport(r,draft),M=reportMeta(r);const ownerOnly=Boolean(privateAppendix?.length||P.criteria.length);
  const para=(t,o={})=>new D.Paragraph(Object.assign({children:[new D.TextRun({text:t,bold:o.bold,size:o.size||21,color:o.color})],spacing:{after:o.after==null?100:o.after}},o.p||{}));
  const textBlock=t=>String(t||'').split(/\r?\n/).map(x=>para(x));
  const border={style:D.BorderStyle.SINGLE,size:4,color:'999999'};const borders={top:border,bottom:border,left:border,right:border};
  const cell=(t,w,hd)=>new D.TableCell({width:{size:w,type:D.WidthType.DXA},borders,margins:{top:60,bottom:60,left:90,right:90},shading:hd?{fill:'0B4D3A',type:D.ShadingType.CLEAR,color:'auto'}:undefined,children:String(t==null?'':t).split('\n').map(x=>new D.Paragraph({bidirectional:/[\u0600-\u06ff]/.test(x),children:[new D.TextRun({text:x,rightToLeft:/[\u0600-\u06ff]/.test(x),bold:hd,size:hd?20:18,color:hd?'FFFFFF':undefined})]}))});
  const table=(heads,rows,widths)=>new D.Table({width:{size:widths.reduce((a,b)=>a+b,0),type:D.WidthType.DXA},columnWidths:widths,rows:[new D.TableRow({tableHeader:true,children:heads.map((h,i)=>cell(h,widths[i],true))})].concat(rows.map(rw=>new D.TableRow({cantSplit:false,children:rw.map((c,i)=>cell(c,widths[i]))})))});
  const kids=[];
  kids.push(new D.Paragraph({heading:D.HeadingLevel.TITLE,children:[new D.TextRun({text:ownerOnly?'Private evaluation report':'Evaluation report',bold:true,color:'0B4D3A'})]}));
  kids.push(table(['Field','Value'],[['Team',M.team],['Stage',M.stage],['Mode',M.mode],['Report status',M.status],['Source file',M.file||'-'],['Exported',M.date]],[2350,10050]));
  const H=t=>new D.Paragraph({heading:D.HeadingLevel.HEADING_1,spacing:{before:260,after:100},children:[new D.TextRun({text:t,bold:true,color:'0B4D3A'})]});
  const stage=STAGES[r.stage];
  if(stage&&r.team){
    kids.push(H('Overall assessment'),...textBlock(P.overview));
    kids.push(H('Important notes for the students'));
    if(r.status==='Committed evaluation'&&/\b(review draft|not committed|no marks are committed)\b/i.test(P.summary))kids.push(para('The recorded notes below are reproduced as saved, including any wording about an earlier draft.',{size:18,color:'555555'}));
    kids.push(...textBlock(P.summary||'No overall comments recorded for this stage. See the criterion-by-criterion feedback below.'));
    if(P.summaryAr)kids.push(para(P.summaryAr,{p:{bidirectional:true,alignment:D.AlignmentType.RIGHT}}));
    if(P.notes.trim()){kids.push(para('Draft working notes (review before sharing)',{bold:true}),...textBlock(P.notes));}
    kids.push(H('Scores and justifications'));
    if(stage.separate)kids.push(table(['Criterion','Score /10','Rubric band','Justification / evidence'],P.criteria.map(c=>[[c.criterion,c.criterionAr].filter(Boolean).join('\n'),[c.na?'Not applicable':c.score??'Not scored',c.criterionAr?(c.na?'لا ينطبق':c.score==null?'غير مُقيّم':displayAr(c.score)):null].filter(x=>x!=null).join('\n'),c.na?'-':c.band,[recordedJustification(c),c.commentAr].filter(Boolean).join('\n')]),[2900,1050,2250,6200]));
    else {kids.push(table(['Group / criterion','Score /10','Rubric band','Marks','Justification / evidence'],P.criteria.map(c=>[[c.group,c.criterion,c.criterionAr].filter(Boolean).join('\n'),[c.na?'Not applicable':c.score??'Not scored',c.criterionAr?(c.na?'لا ينطبق':c.score==null?'غير مُقيّم':displayAr(c.score)):null].filter(x=>x!=null).join('\n'),c.na?'-':c.band,weighted(c)??'-',[recordedJustification(c),c.commentAr].filter(Boolean).join('\n')]),[2800,1000,1980,850,5770]));
      const total=P.criteria.reduce((n,c)=>n+(c.score==null||c.max==null?0:c.score/10*c.max/c.n),0);if(P.complete)kids.push(para(`${r.status==='Committed evaluation'?'Stage marks shown':'Suggested stage marks'}: ${total.toFixed(2)} / ${P.apMax}. Unscored criteria are not included.`,{size:18,color:'555555'}));}
  }else if(P.summary){kids.push(H('Summary'),...textBlock(P.summary));}
  if(P.table.length){kids.push(H('Review by report section'));kids.push(table(['Section','Rating (0-10)','Strengths','Weaknesses','Recommendation'],P.table,[1700,900,3300,3800,2700]));}
  else if(stage&&r.team){kids.push(H('Review by rubric group'));
    const groupRows=stage.g.map(g=>{const rr=P.criteria.filter(c=>c.group===g[0]);return [g[0],`${rr.filter(c=>c.score!==null).length} of ${rr.length}`,rr.filter(c=>c.comment.trim()).length+' recorded'];});
    kids.push(table(['Rubric group','Criteria scored','Criterion comments'],groupRows,[6500,2850,3050]));}
  [['FATAL FLAWS','Fatal flaws'],['PRIORITIZED ACTIONS','Prioritized actions'],['SUGGESTED REWRITES','Suggested rewrites'],['NOT CHECKED','Not checked']].forEach(([k,t])=>{if(P.blocks[k]){kids.push(H(t));kids.push(...textBlock(P.blocks[k]))}});
  if(P.intro.length){kids.push(H(stage&&r.team?'Additional report notes':'Draft'),...P.intro.map(t=>para(t)));}
  if(privateAppendix?.length){kids.push(new D.Paragraph({pageBreakBefore:true,heading:D.HeadingLevel.HEADING_1,keepNext:true,children:[new D.TextRun({text:'Private reviewer notes | Do not share',bold:true,color:'0B4D3A'})]}));for(const section of privateAppendix){kids.push(para(section.title,{bold:true,p:{keepNext:true}}),...textBlock(section.text));}}
  const doc=new D.Document({creator:'SDP Portal',title:ownerOnly?'Private evaluation report':'Evaluation report',styles:{default:{document:{run:{font:'Calibri',size:21}}}},sections:[{properties:{page:{size:{orientation:D.PageOrientation.LANDSCAPE,width:12240,height:15840},margin:{top:900,bottom:900,left:900,right:900}}},footers:{default:new D.Footer({children:[new D.Paragraph({children:[new D.TextRun({text:(ownerOnly?'OWNER ONLY | ': '')+'SDP Portal | '+M.team+' | '+M.stage,size:16,color:'888888'})]})]})},children:kids}]});
  const blob=await D.Packer.toBlob(doc);return {blob,name:fname(r,'docx')};
}
// ---- Excel
async function exportXlsx(r,draft){
  await loadScript(EXCEL_URL);const P=parseReport(r,draft),M=reportMeta(r);const wb=new ExcelJS.Workbook();wb.creator='SDP Portal';
  const hdr=row=>{row.font={bold:true,color:{argb:'FFFFFFFF'}};row.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF0B4D3A'}};row.alignment={vertical:'middle',wrapText:true}};
  const s1=wb.addWorksheet('Summary');s1.columns=[{width:40},{width:110}];
  [['Team',M.team],['Stage',M.stage],['Mode',M.mode],['Report status',M.status],['Source file',M.file||'-'],['Exported',M.date],['Note',r.status==='Committed evaluation'?'Saved assessment.':'Draft or working copy. Not a committed evaluation.']].forEach(x=>s1.addRow(x));
  s1.getColumn(1).font={bold:true};
  if(P.criteria.length){const S=STAGES[r.stage];if(S&&!S.separate&&P.complete)s1.addRow(['Stage marks (scored criteria only)',P.criteria.reduce((n,c)=>n+(c.max==null||c.score==null?0:c.score/10*c.max/c.n),0).toFixed(2)+' of '+P.apMax]);s1.addRow(['Unscored criteria',P.criteria.filter(c=>c.score==null).map(c=>c.criterion).join('; ')||'none'])}
  if(P.overview)s1.addRow(['Overall assessment',P.overview]);s1.addRow(['Important notes for the students',P.summary||'No overall comments recorded for this stage.']);if(P.summaryAr)s1.addRow(['ملاحظات عامة',P.summaryAr]);if(P.notes.trim())s1.addRow(['Draft working notes (review before sharing)',P.notes]);if(P.intro.length)s1.addRow(['Additional report notes',P.intro.join('\n')]);
  [['FATAL FLAWS','Fatal flaws'],['PRIORITIZED ACTIONS','Prioritized actions'],['SUGGESTED REWRITES','Suggested rewrites'],['NOT CHECKED','Not checked']].forEach(([k,t])=>{if(P.blocks[k])s1.addRow([t,P.blocks[k]])});
  s1.eachRow(rw=>{rw.alignment={vertical:'top',wrapText:true}});s1.getColumn(1).font={bold:true};
  if(P.criteria.length&&STAGES[r.stage]?.separate){const s2=wb.addWorksheet('Criteria');s2.columns=[{header:'Criterion',width:45},{header:'Score (0-10)',width:15},{header:'Rubric band',width:26},{header:'Justification / evidence',width:110}];hdr(s2.getRow(1));P.criteria.forEach(c=>s2.addRow([c.criterion,c.score,c.band,recordedJustification(c)]));s2.views=[{state:'frozen',ySplit:1}];}
  else if(P.criteria.length){const s2=wb.addWorksheet('Criteria');s2.columns=[{header:'Group',width:34},{header:'Criterion',width:34},{header:'Group marks',width:12},{header:'Criteria in group',width:12},{header:'Score (0-10)',width:12},{header:'Marks',width:10},{header:'Rubric band',width:26},{header:'Justification / evidence',width:110}];hdr(s2.getRow(1));
    P.criteria.forEach((c,i)=>{const row=s2.addRow([c.group,c.criterion,c.max,c.n,c.score==null?null:c.score,null,c.band,recordedJustification(c)]);const n=i+2;row.getCell(6).value=c.na||c.score==null||c.max==null?null:{formula:`E${n}/10*C${n}/D${n}`,result:weighted(c)};row.getCell(6).numFmt='0.00';row.alignment={vertical:'top',wrapText:true}});
    const n=P.criteria.length+2;if(P.complete)s2.addRow(['Total (scored criteria)','','','','',{formula:`SUM(F2:F${n-1})`}]).font={bold:true};s2.getCell('F'+n).numFmt='0.00';s2.views=[{state:'frozen',ySplit:1}]}
  if(P.criteria.some(c=>c.criterionAr||c.commentAr)){const b=wb.addWorksheet('Bilingual');b.columns=[{header:'Criterion',width:35},{header:'البند',width:35},{header:'Mark / 10',width:15},{header:'الدرجة',width:16},{header:'Reason',width:64},{header:'السبب',width:64}];hdr(b.getRow(1));for(const c of P.criteria)b.addRow([c.criterion,c.criterionAr,c.na?'Not applicable':c.score??'Not scored',c.na?'لا ينطبق':c.score==null?'غير مُقيّم':displayAr(c.score),c.comment,c.commentAr]);}
  if(P.table.length){const s3=wb.addWorksheet('Sections');s3.columns=[{header:'Section',width:28},{header:'Rating (0-10)',width:12},{header:'Strengths',width:60},{header:'Weaknesses',width:70},{header:'Recommendation',width:50}];hdr(s3.getRow(1));P.table.forEach(p=>{const row=s3.addRow([p[0],isNaN(+p[1])?p[1]:+p[1],p[2],p[3],p[4]]);row.alignment={vertical:'top',wrapText:true}});s3.views=[{state:'frozen',ySplit:1}]}
  if(wb.worksheets.length===1){const s=wb.addWorksheet('Draft');s.columns=[{width:140}];String(draft).split('\n').forEach(l=>s.addRow([l]))}
  wb.worksheets.forEach(w=>{w.eachRow((row,rn)=>{let mx=1;row.eachCell({includeEmpty:false},(cell,ci)=>{const v=cell.value;const t=typeof v==='object'&&v!==null?'':String(v==null?'':v);const wd=(w.getColumn(ci).width||10)*1.05;const ln=t.split('\n').reduce((a,p)=>a+Math.max(1,Math.ceil(p.length/wd)),0);if(ln>mx)mx=ln});row.height=Math.min(409,Math.max(15,mx*14+4))});w.pageSetup={orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0}});const buf=await wb.xlsx.writeBuffer();return {blob:new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),name:fname(r,'xlsx')};
}
function exportCsvReport(r,draft){const P=parseReport(r,draft),M=reportMeta(r);
  const rows=P.criteria.length?P.criteria.map(c=>({Team:M.team,Stage:M.stage,Mode:M.mode,Group:c.group,'Group marks':c.max,'Report status':M.status,Criterion:c.criterion,'Score (0-10)':c.score??'','Rubric band':c.band,Marks:weighted(c)??'','Justification / evidence':recordedJustification(c),'Important student notes':P.summary,'Evaluator notes from draft':P.notes,...(c.criterionAr||c.commentAr?{'البند':c.criterionAr,'الدرجة':c.na?'لا ينطبق':c.score==null?'غير مُقيّم':displayAr(c.score),'السبب':c.commentAr,'ملاحظات عامة':P.summaryAr}:{})})):P.table.map(p=>({Team:M.team,Stage:M.stage,Mode:M.mode,Section:p[0],'Rating (0-10)':p[1],Strengths:p[2],Weaknesses:p[3],Recommendation:p[4]}));
  if(!rows.length)rows.push({Team:M.team,Stage:M.stage,Mode:M.mode,Draft:draft});
  const safe=rows.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==='string'&&/^[\s\u200b]*[=+@-]|^[\t\r\n]/.test(v)?'\u0027'+v:v])));
  return {blob:new Blob(['\ufeff'+csvOf(safe)],{type:'text/csv;charset=utf-8'}),name:fname(r,'csv')}}
async function doExport(id,kind){const request=DB.evalreq.find(x=>x.id===id);if(!request)return;const r={...request,notes:$('#r_notes')?.value??request.notes};const d=$('#r_draft')?$('#r_draft').value:r.draft;const msg=$('#ex_msg');
  try{if(msg)msg.textContent='Preparing...';const o=kind==='docx'?await exportDocx(r,d):kind==='xlsx'?await exportXlsx(r,d):exportCsvReport(r,d);window.__lastExport={name:o.name,size:o.blob.size,blob:o.blob};dlBlob(o.name,o.blob);if(msg)msg.textContent='Saved '+o.name}catch(e){if(msg)msg.textContent='Export failed: '+e.message}}
(function(){const orig=openReq;openReq=function(id){orig(id);const r=DB.evalreq.find(x=>x.id===id);if(!r||!r.draft)return;const tb=document.querySelector('#mbox .toolbar');if(!tb)return;
  const old=[...tb.querySelectorAll('button')].find(b=>b.textContent.trim()==='Export');if(old)old.textContent='Text (.txt)';
  const box=document.createElement('div');box.className='toolbar';box.innerHTML=`<b>Export report as:</b> <button class="btn" data-x="docx">Word (.docx)</button> <button class="btn" data-x="xlsx">Excel (.xlsx)</button> <button class="btn ghost" data-x="csv">CSV</button> <span class="hint" id="ex_msg"></span>`;
  tb.parentNode.insertBefore(box,tb);box.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>doExport(id,b.dataset.x))}})();
