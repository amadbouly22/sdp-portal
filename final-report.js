// Final Report rubric content is loaded only from the authenticated owner's records.
const FINAL_REPORT_TITLE = 'EE499 S26 Term 2 Final Report';
let FINAL_REPORT_DESC = {};
let FINAL_REPORT_CRITERIA = [];
function installFinalReportRubric(record){
  const g=record?.groups, d=record?.descriptions, names=g?.[0]?.criteria;
  const ok=record?.separate===true&&Array.isArray(g)&&g.length===1&&g[0].max===null&&Array.isArray(names)&&names.length===15&&new Set(names).size===15&&d&&names.every(c=>typeof c==='string'&&c.trim()&&Object.hasOwn(d,c)&&Array.isArray(d[c])&&d[c].length===5&&d[c].every(x=>typeof x==='string'&&x.trim()));
  FINAL_REPORT_CRITERIA=ok?names.slice():[];
  FINAL_REPORT_DESC=ok?Object.fromEntries(names.map(c=>[c,d[c].slice()])):{};
  if(window.FORM_DESC)window.FORM_DESC.F=FINAL_REPORT_DESC;
  if(ok)STAGES.F.g=[[FINAL_REPORT_TITLE,null,FINAL_REPORT_CRITERIA]];
  return !!ok;
}
