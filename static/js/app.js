const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const pretty = (obj) => JSON.stringify(obj, null, 2);
let refreshTimer;

function setText(selector, value) { const el = $(selector); if (el) el.textContent = value; }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
async function getJSON(url, options={}) {
  const started = performance.now();
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  data.__http = response.status;
  data.__latency = Math.round(performance.now() - started);
  return data;
}

function showSection(name) {
  $$('.nav-item').forEach(x => x.classList.toggle('active', x.dataset.section === name));
  $$('.page-section').forEach(x => x.classList.toggle('active-section', x.id === name));
  window.scrollTo({top: 0, behavior: 'smooth'});
  if (name === 'monitor') loadMonitor();
  if (name === 'logs') loadLogs();
}

async function refreshHealth() {
  try {
    const data = await getJSON('/api/health');
    setText('#healthValue', data.status === 'healthy' ? 'Healthy' : 'Attention');
    setText('#healthTime', `Checked ${new Date(data.timestamp).toLocaleTimeString()}`);
  } catch (e) {
    setText('#healthValue', 'Offline');
    setText('#healthTime', e.message);
  }
}

async function loadMetadata() {
  try {
    const data = await getJSON('/api/metadata');
    setText('#projectId', data.project_id); setText('#serviceId', data.service); setText('#versionId', data.version); setText('#instanceId', data.instance); setText('#deploymentId', data.deployment_id);
    setText('#serviceName', data.service); setText('#versionName', data.version); setText('#envValue', data.environment);
  } catch (e) { console.error(e); }
}

async function loadRuntime() {
  try {
    const data = await getJSON('/api/runtime');
    setText('#runtimeOutput', pretty(data));
    setText('#sidebarRuntime', `Python ${data.python}`);
    const cards = [['Python Version', data.python], ['App Engine Runtime', data.runtime], ['Service', data.service || 'default'], ['Instance', data.hostname], ['Process', `PID ${data.process_id}`], ['Platform', data.platform], ['Uptime', `${data.uptime_seconds}s`]];
    const holder = $('#runtimeCards');
    if (holder) holder.innerHTML = cards.map(([k,v]) => `<div class="runtime-mini"><span>${escapeHtml(k)}</span><b>${escapeHtml(v)}</b></div>`).join('');
  } catch (e) { setText('#runtimeOutput', e.message); }
}

async function runSystemCheck(outputSelector) {
  try {
    const data = await getJSON('/api/system-check');
    if (outputSelector) setText(outputSelector, pretty(data));
    return data;
  } catch (e) { if (outputSelector) setText(outputSelector, e.message); throw e; }
}

async function loadMonitor() {
  try {
    const data = await getJSON('/api/requests');
    setText('#requestCount', data.requests); setText('#successCount', data.successful); setText('#failedCount', data.failed); setText('#averageLatency', `${data.average_ms} ms`);
    const body = $('#requestTable');
    body.innerHTML = data.recent.length ? data.recent.map(r => `<tr><td>${escapeHtml(new Date(r.timestamp).toLocaleTimeString())}</td><td><b>${escapeHtml(r.path)}</b></td><td><span class="status-code ${r.status >= 400 ? 'bad' : 'good'}">${escapeHtml(r.status)}</span></td><td>${escapeHtml(r.duration_ms)} ms</td></tr>`).join('') : '<tr><td colspan="4">No API activity yet.</td></tr>';
  } catch (e) { setText('#requestCount', '—'); }
}

async function runDiagnostics() {
  const list = $('#diagnosticList'); list.innerHTML = '<div class="loading-state">Running live checks…</div>';
  try {
    const data = await getJSON('/api/system-check');
    list.innerHTML = data.checks.map(c => `<div class="diag-row"><span class="check-icon">✓</span><div><b>${escapeHtml(c.name)}</b><small>${escapeHtml(c.detail)}</small></div><strong>PASS</strong></div>`).join('');
    setText('#diagnosticStatus', data.status === 'healthy' ? 'All checks passed' : 'Attention required');
    setText('#diagnosticTime', `Checked ${new Date(data.checked_at).toLocaleTimeString()}`);
    setText('#scoreRing', `${data.checks.length}/${data.checks.length}`);
  } catch (e) { list.innerHTML = `<div class="error-state">${escapeHtml(e.message)}</div>`; setText('#diagnosticStatus','Check failed'); }
}

async function loadLogs() {
  try {
    const data = await getJSON('/api/logs');
    const container = $('#logsContainer');
    container.innerHTML = data.logs.length ? data.logs.map(l => `<div class="log-row"><span>${escapeHtml(new Date(l.timestamp).toLocaleTimeString())}</span><b class="log-${String(l.level).toLowerCase()}">${escapeHtml(l.level)}</b><span>${escapeHtml(l.message)}</span>${l.duration_ms != null ? `<em>${escapeHtml(l.duration_ms)} ms</em>` : ''}</div>`).join('') : '<div class="empty-state">No application events yet.</div>';
  } catch (e) { $('#logsContainer').innerHTML = `<div class="error-state">${escapeHtml(e.message)}</div>`; }
}

async function echo() {
  const input = $('#echoInput');
  setText('#echoOutput', 'Sending request…');
  try { setText('#echoOutput', pretty(await getJSON('/api/echo', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({message:input.value})}))); input.value = ''; loadMonitor(); } catch(e) { setText('#echoOutput', e.message); }
}

async function saveSettings() {
  const payload = {application_name: $('#settingName').value, service: $('#settingService').value, environment_label: $('#settingEnvironment').value, refresh_interval: $('#settingRefresh').value};
  try { const data = await getJSON('/api/settings', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)}); setText('#settingsMessage','✓ Configuration saved locally'); clearTimeout(window.saveMsg); window.saveMsg=setTimeout(()=>setText('#settingsMessage',''),2500); scheduleRefresh(Number(data.settings.refresh_interval)); } catch(e) { setText('#settingsMessage', `✕ ${e.message}`); }
}

function scheduleRefresh(seconds=10) { clearInterval(refreshTimer); refreshTimer=setInterval(()=>{refreshHealth(); loadMetadata(); loadRuntime();}, Math.max(5, seconds)*1000); }

$$('.nav-item').forEach(btn => btn.addEventListener('click', () => showSection(btn.dataset.section)));
$('#refreshBtn').addEventListener('click', ()=>{refreshHealth();loadMetadata();loadRuntime();loadMonitor();});
$('#refreshEnvBtn').addEventListener('click', ()=>{refreshHealth();loadMetadata();});
$('#systemCheckBtn').addEventListener('click', ()=>{showSection('diagnostics');runDiagnostics();});
$('#testApiBtn').addEventListener('click', ()=>{showSection('api');$('#healthBtn').click();});
$('#liveRuntimeBtn').addEventListener('click', ()=>{showSection('runtime');loadRuntime();});
$('#heroCheckBtn').addEventListener('click', ()=>{showSection('diagnostics');runDiagnostics();});
$('#heroRuntimeBtn').addEventListener('click', ()=>{showSection('runtime');loadRuntime();});
$('#runtimeRefreshBtn').addEventListener('click', loadRuntime);
$('#envViewBtn').addEventListener('click', ()=>alert('Environment metadata is available in the Runtime response and Overview identity panel.'));
$('#healthBtn').addEventListener('click', async()=>{setText('#healthOutput','Calling…');try{setText('#healthOutput',pretty(await getJSON('/api/health')))}catch(e){setText('#healthOutput',e.message)}loadMonitor();});
$('#metadataBtn').addEventListener('click', async()=>{setText('#metadataOutput','Calling…');try{setText('#metadataOutput',pretty(await getJSON('/api/metadata')))}catch(e){setText('#metadataOutput',e.message)}loadMonitor();});
$('#runtimeApiBtn').addEventListener('click', async()=>{setText('#runtimeApiOutput','Calling…');try{setText('#runtimeApiOutput',pretty(await getJSON('/api/runtime')))}catch(e){setText('#runtimeApiOutput',e.message)}loadMonitor();});
$('#systemApiBtn').addEventListener('click', async()=>{setText('#systemApiOutput','Calling…');try{setText('#systemApiOutput',pretty(await runSystemCheck()))}catch(e){setText('#systemApiOutput',e.message)}loadMonitor();});
$('#echoBtn').addEventListener('click', echo); $('#echoInput').addEventListener('keydown',e=>{if(e.key==='Enter') echo();});
$('#monitorRefreshBtn').addEventListener('click', loadMonitor); $('#diagnosticsBtn').addEventListener('click', runDiagnostics); $('#logsRefreshBtn').addEventListener('click', loadLogs);
$('#clearLogsBtn').addEventListener('click', async()=>{if(confirm('Clear the local application log history?')){await fetch('/api/logs',{method:'DELETE'});loadLogs();}});
$('#saveSettingsBtn').addEventListener('click', saveSettings);
$('#openAppBtn').addEventListener('click', ()=>window.open('http://localhost:8080','_blank'));
$('#openAdminBtn').addEventListener('click', ()=>window.open('http://localhost:8000','_blank'));
setInterval(()=>setText('#clock',new Date().toLocaleTimeString()),1000);
refreshHealth(); loadMetadata(); loadRuntime(); loadMonitor(); scheduleRefresh(10);
