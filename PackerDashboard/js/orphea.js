const sensorIcons=['◉','↗','⚖','▤'];
const fallback={latest:{cup_fill:null,speed:null,avg_weight:null,instantaneous_production:null},summary:{run_id:'—',lot:'—',fruit:null,bins:null},trend:[],utilization:null,fetchedAt:null};
const n=(value,digits=1)=>value==null||value===''?'—':Number.isFinite(Number(value))?Number(value).toLocaleString(undefined,{maximumFractionDigits:digits}):'—';
function renderData(data){
 const latest=data.latest||fallback.latest, summary=data.summary||fallback.summary;
 const cards=[['Cup fill',n(latest.cup_fill)+' %','Current cup fill','green'],['Sizer speed',n(latest.speed)+' rpm','Current speed','blue'],['Average fruit weight',n(latest.avg_weight,2)+' kg','Latest average','orange'],['Instant production',n(latest.instantaneous_production,1)+' kg/h','Current throughput','purple']];
 document.getElementById('sensorGrid').innerHTML=cards.map((s,i)=>`<article class="sensor-card"><div class="sensor-head"><span class="kpi-icon ${s[3]}">${sensorIcons[i]}</span><span class="sensor-status">● Live</span></div><h3>${s[0]}</h3><p>${s[2]}</p><span class="sensor-value">${s[1]}</span></article>`).join('');
 document.getElementById('utilizationValue').textContent=data.utilization==null?'—':n(data.utilization)+'%';
 document.getElementById('runId').textContent=summary.run_id??'—';document.getElementById('lotId').textContent=summary.lot??'—';document.getElementById('fruitCount').textContent=n(summary.fruit,0);document.getElementById('binCount').textContent=n(summary.bins,0);
 const qualityBox=document.getElementById('qualityBreakdown')||(()=>{const el=document.createElement('div');el.id='qualityBreakdown';el.className='quality-breakdown';const note=document.querySelector('.system-note');note?.before(el);return el})();const quality=(data.quality||[]).slice(0,5);qualityBox.innerHTML=quality.length?`<div class="quality-title"><span>Quality mix</span><small>Globalscan / Orphea</small></div>`+quality.map(q=>`<div class="quality-row"><span>${q.label??'Unknown'}</span><b>${n(q.percent,1)}%</b></div><div class="quality-bar"><i style="width:${Math.max(0,Math.min(100,Number(q.percent)||0))}%"></i></div>`).join(''):'<div class="quality-title"><span>Quality mix</span><small>Globalscan / Orphea</small></div><span class="muted">No quality rows returned for this lot.</span>';
 const rows=(data.trend||[]).map(x=>Number(x.cup_fill)).filter(Number.isFinite);const max=rows.length?Math.max(...rows,100):100;const points=rows.length?rows.map((v,i)=>`${Math.round(i*700/(rows.length-1||1))} ${220-(v/max*190)}`):['0 170','700 170'];const path=points.join(' L ');document.getElementById('orpheaLinePath').setAttribute('d','M'+path);document.getElementById('orpheaArea').setAttribute('d','M'+path+' L 700 220 L 0 220Z');
 const labels=document.querySelectorAll('#chartLabels span');const times=(data.trend||[]).filter((_,i)=>i%Math.max(1,Math.floor((data.trend||[]).length/5))===0).slice(0,5).map(x=>new Date(x.horodatage).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}));labels.forEach((el,i)=>el.textContent=times[i]||'—');
 document.getElementById('trendCaption').textContent=`${document.getElementById('orpheaLine').selectedOptions[0].text} · Last 24 hours`;document.getElementById('lineStatus').textContent=data.fetchedAt?'Live':'Offline';
}
async function fetchOrphea(){const line=document.getElementById('orpheaLine').value;try{const response=await fetch(`/api/cupfill?line=${encodeURIComponent(line)}`);if(!response.ok)throw new Error('backend unavailable');renderData(await response.json())}catch(error){renderData(fallback)}}
const esc=value=>String(value??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderHistory(lots){let panel=document.getElementById('lotHistoryPanel');if(!panel){panel=document.createElement('section');panel.id='lotHistoryPanel';panel.className='panel lot-history';document.querySelector('.content-grid').after(panel)}panel.innerHTML=`<div class="panel-heading"><div><h2>Lot history</h2><p>Latest lots recorded by Orphea</p></div><span class="text-link">${lots.length} lots</span></div><div class="table-scroll"><table><thead><tr><th>Lot</th><th>Run ID</th><th>Grower</th><th>Orchard</th><th>Bins</th><th>Weight</th></tr></thead><tbody>${lots.map(l=>`<tr><td><b>${esc(l.lot)}</b></td><td>${esc(l.run_id)}</td><td>${esc(l.grower)}</td><td>${esc(l.orchard)}</td><td>${n(l.bins,0)}</td><td>${n(l.weight,1)} kg</td></tr>`).join('')||'<tr><td colspan="6">No lot history returned.</td></tr>'}</tbody></table></div>`}
async function fetchHistory(){try{const response=await fetch(`/api/orphea/history?line=${encodeURIComponent(document.getElementById('orpheaLine').value)}`);if(!response.ok)throw new Error('history unavailable');renderHistory((await response.json()).lots||[])}catch{renderHistory([])}}
document.getElementById('orpheaLine').addEventListener('change',fetchHistory);fetchHistory();
document.getElementById('orpheaLine').addEventListener('change',fetchOrphea);document.getElementById('refreshSensors').addEventListener('click',e=>{e.currentTarget.textContent='↻ Refreshing…';fetchOrphea().finally(()=>e.currentTarget.textContent='✓ Synced just now')});fetchOrphea();
window.setInterval(() => {
 if (document.visibilityState !== 'visible') return;
 fetchOrphea();
 fetchHistory();
}, 60000);
document.addEventListener('visibilitychange', () => {
 if (document.visibilityState === 'visible') {
  fetchOrphea();
  fetchHistory();
 }
});
const authUserScript=document.createElement('script');authUserScript.src='js/auth-user.js';document.head.append(authUserScript);
