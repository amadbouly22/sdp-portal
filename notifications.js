// Review-ready notices. Local read state only; never accepts a draft or changes marks.
(() => {
  'use strict';
  let account = '', channel = null, lastCheck = 0, busy = false, baseline = null;
  let refreshTimer = null, channelState = 'not connected';
  const originalLoad = loadAll;
  const originalRoute = route;
  const noticeKey = suffix => 'sdp-review-' + account + '-' + suffix;
  const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(noticeKey(key))) ?? fallback; } catch (_) { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(noticeKey(key), JSON.stringify(value)); } catch (_) {} };
  function fingerprint(r) {
    let h = 2166136261;
    for (const c of r.draft || '') { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return r.id + ':' + (h >>> 0).toString(16);
  }
  const ready = () => (DB.evalreq || []).filter(r => r.status === 'draft-ready' && r.draft).slice().reverse();
  function unseen() { const seen = read('seen', []); return ready().filter(r => !seen.includes(fingerprint(r))); }
  function announce() {
    const current = ready().map(fingerprint);
    if (baseline && read('alerts', false) && 'Notification' in window && Notification.permission === 'granted') {
      const fresh = ready().filter(r => !baseline.includes(fingerprint(r)) && !read('seen', []).includes(fingerprint(r)));
      if (fresh.length) {
        try {
          const n = new Notification('SDP review ready', {body: fresh.length === 1 ? (fresh[0].team ? teamName(fresh[0].team) : 'A new project draft') + ' is ready for your review.' : fresh.length + ' new drafts are ready for your review.', tag: 'sdp-review-ready'});
          n.onclick = () => { window.focus(); location.hash = '#aieval'; n.close(); };
        } catch (_) { /* Some browsers require an installed web app. The in-page notice remains available. */ }
      }
    }
    baseline = current;
  }
  function mark(ids) {
    const seen = read('seen', []);
    for (const r of ready().filter(r => ids.includes(r.id))) if (!seen.includes(fingerprint(r))) seen.push(fingerprint(r));
    write('seen', seen.slice(-600));
    render();
  }
  function render() {
    const main = document.getElementById('main');
    if (!main || main.classList.contains('hide') || !account) return;
    const view = (location.hash.slice(1) || 'dashboard').split(':')[0];
    let box = document.getElementById('review-notice');
    if (!['dashboard', 'aieval'].includes(view)) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('section'); box.id = 'review-notice'; box.className = 'review-notice panel'; main.prepend(box); }
    const rows = ready(), fresh = unseen();
    const enabled = read('alerts', false) && 'Notification' in window && Notification.permission === 'granted';
    box.innerHTML = `<div class="review-notice-head"><div><h2>${rows.length ? rows.length + ' draft' + (rows.length === 1 ? '' : 's') + ' ready for review' : 'Review notifications'}</h2><p>${fresh.length ? fresh.length + ' new or updated. ' : ''}Drafts are suggestions only. No marks are accepted or saved here.</p></div><button class="btn sm" data-check ${busy ? 'disabled' : ''}>${busy ? 'Checking...' : 'Check now'}</button></div>
      ${rows.length ? `<details ${fresh.length ? 'open' : ''}><summary>${fresh.length ? 'New and updated drafts' : 'View ready drafts'}</summary><ul class="review-ready-list">${(fresh.length ? fresh : rows).map(r => `<li><div><strong>${esc(r.team ? teamName(r.team) : (r.title || 'Project draft'))}</strong><span>${esc(r.team ? (r.stage==='F'?'Final Report':'Stage ' + r.stage) : r.mode)} · Ready for your review</span></div><button class="btn sm" data-open="${esc(r.id)}">Open draft</button></li>`).join('')}</ul></details>` : '<p>No draft-ready requests at the last check.</p>'}
      <div class="review-notice-actions">${fresh.length ? '<button class="btn sm secondary" data-seen>Mark notices as seen</button>' : ''}<button class="btn sm secondary" data-alerts>${enabled ? 'Turn browser alerts off' : 'Enable browser alerts'}</button></div>
      <p class="hint" id="review-alert-help">Browser alerts are optional and work only while this portal is open, where your browser supports them. They do not send SMS or email. ${channelState === 'live' ? 'Live connection open.' : 'Open or refresh the portal, or use Check now, to see the latest state.'}${lastCheck ? ' Last checked ' + new Date(lastCheck).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}) + '.' : ''}</p>`;
    box.querySelector('[data-check]').onclick = refresh;
    box.querySelector('[data-alerts]').onclick = toggleAlerts;
    const seen = box.querySelector('[data-seen]'); if (seen) seen.onclick = () => mark(fresh.map(r => r.id));
    box.querySelectorAll('[data-open]').forEach(button => button.onclick = () => {
      const id = button.dataset.open; mark([id]);
      if (location.hash !== '#aieval') { location.hash = '#aieval'; setTimeout(() => openReq(id), 0); }
      else openReq(id);
    });
  }
  async function refresh() {
    if (busy || !account) return;
    busy = true; render();
    try { await loadAll(); } finally { busy = false; render(); }
  }
  async function toggleAlerts() {
    if (!('Notification' in window)) { document.getElementById('review-alert-help').textContent = 'This browser does not support browser alerts. The in-portal notice still works.'; return; }
    if (read('alerts', false) && Notification.permission === 'granted') { write('alerts', false); render(); return; }
    baseline = ready().map(fingerprint);
    const permission = await Notification.requestPermission();
    write('alerts', permission === 'granted'); render();
    if (permission !== 'granted') document.getElementById('review-alert-help').textContent = 'Browser alerts were not enabled. The in-portal notice still works. You can change permission in your browser settings.';
  }
  async function connect(session) {
    const id = session && session.user && session.user.id || '';
    if (id === account) return;
    if (channel) { sb.removeChannel(channel); channel = null; }
    const previousAccount = account; account = id; if (previousAccount) baseline = null; channelState = 'not connected';
    if (!account) { document.getElementById('review-notice')?.remove(); return; }
    if (DB.team.length && baseline === null) baseline = ready().map(fingerprint);
    channel = sb.channel('review-ready-' + account).on('postgres_changes', {event: '*', schema: 'public', table: 'records', filter: 'kind=eq.evalreq'}, () => {
      clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 1200);
    }).subscribe(status => { channelState = status === 'SUBSCRIBED' ? 'live' : 'not connected'; render(); });
    render();
  }
  loadAll = async function () { await originalLoad(); lastCheck = Date.now(); announce(); render(); };
  route = function () { originalRoute(); if (baseline === null) { baseline = ready().map(fingerprint); lastCheck = Date.now(); } render(); };
  window.removeEventListener('hashchange', originalRoute);
  window.addEventListener('hashchange', route);
  sb.auth.getSession().then(({data}) => connect(data.session));
  sb.auth.onAuthStateChange((_event, session) => { setTimeout(() => connect(session), 0); });
})();
