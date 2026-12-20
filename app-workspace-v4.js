const SB_URL='https://zndgoxfelkvsycnkwvxk.supabase.co';
const SB_KEY='sb_publishable_wqNkYrd-cvp_v8q1yuZKAg_ufPtLKZC';
const sb=supabase.createClient(SB_URL,SB_KEY,{auth:{flowType:'implicit'}});
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const emptyDB=()=>({idea:[],proposal:[],team:[],meeting:[],evaluation:[],document:[],evalreq:[],rubric:[]});
let DB=emptyDB(), sdpAuthorized=false, sdpSessionEpoch=0;
const VIEWS=[['dashboard','Dashboard','\u25A3'],['ideas','Idea Bank','\u270E'],['proposals','Proposals','\uD83D\uDCC4'],['teams','Teams','\uD83D\uDC65'],['meetings','Meeting Minutes','\uD83D\uDCC5'],['evals','Evaluations','\u2713'],['docs','Reports & Files','\uD83D\uDCC1'],['aieval','Evaluation Drafts','\u2728'],['rubrics','Rubrics','\u2630'],['export','Export','\u21E9']];
async function loadAll(){
  if(!sdpAuthorized)return;const epoch=sdpSessionEpoch;
  const {data,error}=await sb.from('records').select('*').order('created_at');
  if(!sdpAuthorized||epoch!==sdpSessionEpoch)return;
  if(error){alert('Load error: '+error.message);return}
  DB={idea:[],proposal:[],team:[],meeting:[],evaluation:[],document:[],evalreq:[],rubric:[]};
  data.forEach(r=>{if(DB[r.kind])DB[r.kind].push({id:r.id,created:r.created_at,...r.data})});if(window.applyRubrics)applyRubrics();
}
async function save(kind,obj){
  const {id,created,...data}=obj;
  let res;
  if(id) res=await sb.from('records').update({data}).eq('id',id);
  else res=await sb.from('records').insert({kind,data});
  if(res.error){alert('Save error: '+res.error.message);return false}
  await loadAll();return true;
}
async function del(id){if(!confirm('Delete this record?'))return;const r=await sb.from('records').delete().eq('id',id);if(r.error)alert(r.error.message);await loadAll();route()}
function openModal(html){$('#mbox').innerHTML=html;$('#modal').classList.add('on')}
function closeModal(){$('#modal').classList.remove('on')}
function teamRole(t){if(!t)return '';const a=((t.advisor||'')+' '+(t.coadvisor||''));if(/madbouly/i.test(a))return 'Supervisor (own team)';if(a.trim().length>3)return 'External evaluator';return t.role||'External evaluator'}
function teamName(id){const t=DB.team.find(x=>x.id===id);return t?('Team '+t.no+' - '+t.title):'-'}
function route(){if(!sdpAuthorized)return;const v=(location.hash.slice(1)||'dashboard').split(':')[0];
  $('#nav').innerHTML=VIEWS.map(x=>`<a href="#${x[0]}" class="${x[0]===v?'on':''}"><i>${x[2]}</i>${x[1]}</a>`).join('');
  const f=window['view_'+v];$('#main').innerHTML='';if(f)f($('#main'));}
window.addEventListener('hashchange',route);
function lockSdp(){sdpAuthorized=false;sdpSessionEpoch++;DB=emptyDB();window.clearSdpWorkspace?.();window.clearProjectSummary?.();closeModal();$('#mbox').replaceChildren();$('#main').replaceChildren();$('#login').classList.remove('hide');$('#side').classList.add('hide');$('#main').classList.add('hide');}
async function boot(){
  const {data:{session}}=await sb.auth.getSession();
  if(!session){lockSdp();return}
  sdpAuthorized=true;$('#login').classList.add('hide');$('#side').classList.remove('hide');$('#main').classList.remove('hide');
  await loadAll();route();
}
$('#lbtn').onclick=async()=>{const {error}=await sb.auth.signInWithPassword({email:$('#lemail').value.trim(),password:$('#lpass').value});
  if(error){$('#lerr').textContent=error.message}else{$('#lpass').value='';boot()}};
$('#lpass').addEventListener('keydown',e=>{if(e.key==='Enter')$('#lbtn').click()});
$('#logout').onclick=async e=>{e.preventDefault();await sb.auth.signOut();boot()};
$('#forgot').onclick=async e=>{e.preventDefault();const em=$('#lemail').value.trim();
  if(!em){$('#lerr').textContent='Enter your email above first.';return}
  $('#lerr').textContent='Sending...';const {error}=await sb.auth.resetPasswordForEmail(em,{redirectTo:location.origin+location.pathname});
  $('#lerr').textContent=error?('Error: '+error.message):'Reset email sent. Open the link in it to choose a new password.'};
sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT')lockSdp();if(ev==='PASSWORD_RECOVERY'){lockSdp();$('#login').classList.remove('hide');$('#side').classList.add('hide');$('#main').classList.add('hide');$('#lform').classList.add('hide');$('#resetbox').classList.remove('hide')}});
$('#rbtn').onclick=async()=>{const p1=$('#rpass1').value,p2=$('#rpass2').value;
  if(p1.length<6){$('#rerr').textContent='Password must be at least 6 characters.';return}
  if(p1!==p2){$('#rerr').textContent='Passwords do not match.';return}
  $('#rerr').textContent='Saving...';const {error}=await sb.auth.updateUser({password:p1});
  if(error){$('#rerr').textContent='Error: '+error.message;return}
  alert('Password updated. You are signed in with the new password.');location.hash='';boot()};
$('#chpw').onclick=async e=>{e.preventDefault();openModal(`<h2>Change password</h2>
  <label>New password</label><input type="password" id="cp1" style="width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:7px" autocomplete="new-password">
  <label>Confirm new password</label><input type="password" id="cp2" style="width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:7px" autocomplete="new-password">
  <div class="err" id="cperr"></div>
  <div style="margin-top:12px;text-align:right"><button class="btn ghost" onclick="closeModal()">Cancel</button> <button class="btn" id="cpbtn">Update password</button></div>`);
  $('#cpbtn').onclick=async()=>{const p1=$('#cp1').value,p2=$('#cp2').value;
    if(p1.length<6){$('#cperr').textContent='Password must be at least 6 characters.';return}
    if(p1!==p2){$('#cperr').textContent='Passwords do not match.';return}
    $('#cperr').textContent='Saving...';const {error}=await sb.auth.updateUser({password:p1});
    if(error){$('#cperr').textContent='Error: '+error.message;return}
    closeModal();alert('Password updated. Use it next time you sign in.')}};

$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')closeModal()});
boot();
