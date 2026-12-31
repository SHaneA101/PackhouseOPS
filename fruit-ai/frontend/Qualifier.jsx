import {Photo,OpenPhoto} from './packhouse.jsx';
﻿import React,{useEffect,useRef,useState} from 'react';
import {gradingEvidence} from './stem.mjs';
import {grades,exampleAI,loadProfile,assessAI} from './grading.mjs';
import {predictPhoto} from './batchPredict.mjs';
import {reference,summarize,sample} from './qualifier.mjs';
import './qualifier.css';
import {Threshold} from './Suggestions.jsx';

function Report({report,preview,download}){
 const {version,finished}=report;
 const [confidence,adjust]=useState(report.profile.confidence);
 const profile={...report.profile,confidence};
 const rows=report.rows.map(r=>{
  if(!r.detections)return r;
  const result=assessAI(profile,r.detections);
  return {...r,ai:result.grade,reason:result.reason};
 });
 const m=summarize(rows);
 const before=report.baseline&&summarize(rows.map(r=>({
  human:r.human,error:r.before?.error,ai:r.before?.detections?assessAI(profile,r.before.detections).grade:null
 })));
 const [differences,filter]=useState(false);
 function exportScore(){
  const quote=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
  const table=[['Image','Filename','Model','Profile','Confidence %','Human Q','Reference source','AI Q','Match','Reason','Total score','Baseline model','Baseline Q','Baseline error'],
   ...rows.map(r=>[r.id,r.original_name,version,profile.name,profile.confidence,r.human,r.source,r.ai,
    r.ai===r.human?'Yes':'No',r.error||r.reason,m.score,report.baseline,
    r.before?.detections?assessAI(profile,r.before.detections).grade:null,r.before?.error])];
  download('quality-comparison.csv',table.map(row=>row.map(quote).join(',')).join('\r\n'),'text/csv');
 }
 return <section className="panel">
  {!report.stemRule&&<p role="alert">This saved report predates stem filtering. Run again to update the human reference grades.</p>}
  <div className="grade-line"><h3>Human vs AI · {rows.length} images</h3>
   <button className="secondary" onClick={exportScore}>Export CSV</button></div>
  <p>{new Date(finished).toLocaleString()} · Model v{version} · {profile.name} · {profile.confidence}% default confidence · {new Set(rows.map(r=>r.capture||r.id)).size} captures</p>
  {report.rows.some(r=>r.detections)&&<div className="grade-tools">
   <Threshold value={confidence} onChange={adjust}/>
   <p>Custom defect minimums stay fixed.</p>
   <button className="secondary" onClick={()=>adjust(report.profile.confidence)}>Reset to {report.profile.confidence}%</button>
   <span>Comparison only · Saved rules stay unchanged</span>
  </div>}
  {before&&<div className="grade-table"><h3>Same images · Same reference grades</h3>
   <table><thead><tr><th>Model</th><th>Overall</th>{grades.map(q=><th key={q}>Q{q}</th>)}<th>Graded</th><th>Errors</th></tr></thead>
    <tbody>{[[report.baseline,before],[version,m]].map(([v,result])=><tr key={v}>
     <th>v{v}</th><td>{result.score}</td>{result.byGrade.map((g,i)=><td key={i}>{g.score}</td>)}
     <td>{result.graded} / {result.total}</td><td>{result.errors}</td></tr>)}</tbody>
   </table>
   <p>{before.errors||m.errors?'Resolve inference errors before drawing conclusions.':
     'Change in total score · '+(100*(m.matches-before.matches)/m.total).toFixed(1)+' percentage points'} · Details below for v{version}</p>
  </div>}
  <div className="qual-scores" role="status">
   <div><span>Total score</span><b>{m.score}</b>{m.matches} exact matches out of {m.total}</div>
   <div><span>Agreement on graded images</span><b>{m.agreement}</b>{m.matches} matches out of {m.graded} graded</div>
   <div><span>No AI grade</span><b>{m.total-m.graded}</b>{m.review} need review · {m.errors} errors</div>
  </div>
  <p>Each selected image counts once. Missing AI grades count as missed matches in the total. Rows show the human grade and columns show the AI grade. {rows.filter(r=>r.source==='From marks').length} reference grades came from reviewed marks.</p>
  <div className="grade-table"><table><thead><tr><th>Human</th>{grades.map(g=><th key={g}>AI Q{g}</th>)}<th>No grade</th><th>Matched</th><th>Score</th></tr></thead>
   <tbody>{m.byGrade.map((r,i)=><tr key={i}><th>Q{i+1}</th>{r.distribution.map((n,j)=><td key={j} className={i===j?'qual-match':''}>{n}</td>)}
   <td>{r.total-r.graded}</td><td>{r.matches} / {r.total}</td><td><b>{r.score}</b></td></tr>)}</tbody></table></div>
  <p>Reviewed images may include training examples or previously accepted AI suggestions. This score measures agreement on your selection.</p>
  <details><summary>Check individual results · {m.total-m.matches} without a match</summary>
   <button className="secondary" aria-pressed={differences} onClick={()=>filter(!differences)}>Differences only</button>
   <div className="grade-table"><table><thead><tr><th>Image</th><th>Human</th><th>AI</th><th>Outcome</th><th>Reason</th></tr></thead>
    <tbody>{rows.filter(r=>!differences||r.human!==r.ai).map(r=><tr key={r.id}>
     <td><OpenPhoto src={preview(r)}>#{r.id} · {r.channel}</OpenPhoto></td>
     <td>Q{r.human} · {r.source}</td><td>{r.ai?'Q'+r.ai:r.error?'Error':'Review'}</td>
     <td>{r.ai===r.human?'Match':r.ai?'Different':'No grade'}</td><td>{r.error||r.reason}</td></tr>)}</tbody></table></div>
  </details>
 </section>
}

export default function Qualifier({fruit,library,models,classes,api,preview,download,active}){
 const key='pack.qualifier.'+fruit;
 const [report,setReport]=useState(()=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}});
 const [chosen,choose]=useState([]),[manual,setManual]=useState({});
 const [search,find]=useState(''),[channel,setChannel]=useState(''),[only,setOnly]=useState(false);
 const [refs,setRefs]=useState({}),[profile,setProfile]=useState(null);
 const [notice,message]=useState(''),[progress,setProgress]=useState(null);
 const controller=useRef(null);
 const [candidate,setCandidate]=useState(0),[previous,setPrevious]=useState(0);
 const model=models.find(m=>m.id===candidate)||models.find(m=>m.promoted);
 const baseline=models.find(m=>m.id===previous&&m.id!==model?.id);
 const reviewed=library.filter(r=>r.reviewed&&r.fruit===fruit);
 const ids=reviewed.map(r=>r.id).join(',');
 const [reload,retry]=useState(0);
 useEffect(()=>{
  if(!active||progress!==null)return;
  const ctl=new AbortController();
  let rules;
  try{rules=loadProfile(exampleAI(fruit,classes))}
  catch(e){message(e.message);setProfile(null);return}
  setProfile(rules);setRefs({});
  const queue=reviewed.slice(),values={};
  async function worker(){
   while(queue.length&&!ctl.signal.aborted){
    const row=queue.shift();
    let value;
    try{
     const marks=await api('/api/images/'+row.id+'/annotations',{signal:ctl.signal});
     value={grade:reference(row,marks,rules),labels:[...new Set(gradingEvidence(marks,row).map(m=>classes[m.class_id]))].join(', ')||(marks.length?'Stem only · choose grade':'')};
    }catch{value={error:true}}
    values[row.id]=value;
   }
  }
  Promise.all(Array.from({length:4},worker)).then(()=>{if(!ctl.signal.aborted)setRefs(values)});
  return ()=>ctl.abort();
 },[active,ids,reload,progress!==null]);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const human=id=>manual[id]||refs[id]?.grade;
 const eligible=r=>!!refs[r.id]&&!refs[r.id].error;
 const selected=reviewed.filter(r=>chosen.includes(r.id));
 const filtered=reviewed.filter(r=>(!only||chosen.includes(r.id))&&(!channel||r.channel===channel)&&
  (r.id+' '+r.original_name).toLowerCase().includes(search.trim().toLowerCase()));
 const ready=filtered.filter(r=>eligible(r)&&human(r.id));
 const missing=selected.filter(r=>!eligible(r)||!human(r.id)).length;
 const running=progress!==null;
 async function run(){
  if(!selected.length||missing||running||!model||!profile)return;
  const ctl=new AbortController();controller.current=ctl;
  setProgress(0);message('');
  const rows=[];
  try{
   const current=await api('/api/images?fruit='+fruit,{signal:ctl.signal});
   if(selected.some(r=>!current.some(i=>i.id===r.id&&i.reviewed)))throw Error('Review status changed. Refresh your selection.');
   for(const r of selected){
    if(ctl.signal.aborted)return;
    const item={...r,human:human(r.id),source:manual[r.id]?'Manual':'From marks',ai:null};
    try{
     const data=await predictPhoto(api,r,model,AbortSignal.any([ctl.signal,AbortSignal.timeout(90000)]));
     item.detections=data.detections;
    }catch(e){if(ctl.signal.aborted)return;item.error=e.message}
    if(baseline){
     if(ctl.signal.aborted)return;
     try{
      const result=await predictPhoto(api,r,baseline,AbortSignal.any([ctl.signal,AbortSignal.timeout(90000)]));
      item.before={detections:result.detections};
     }catch(e){if(ctl.signal.aborted)return;item.before={error:e.message}}
    }
    rows.push(item);setProgress(rows.length);
   }
   if(ctl.signal.aborted)return;
   const next={rows,stemRule:true,baseline:baseline?.version,version:model.version,profile,finished:Date.now()};
   setReport(next);
   try{localStorage.setItem(key,JSON.stringify(next))}catch{message('Report available until you leave. Export CSV to keep a copy.')}
  }catch(e){message(ctl.signal.aborted?'Comparison stopped.':e.message)}
  finally{setProgress(null)}
 }
 const loading=Object.keys(refs).length<reviewed.length;
 const failed=Object.values(refs).filter(r=>r.error).length;
 return <div className="qualifier">
  <section className="panel">
   <div className="grade-line"><h3>Quality qualifier · Human vs AI</h3>
    <b className="grade-tag">{selected.length} / 50 selected</b></div>
   <div className="grade-tools">
    <label>Model to evaluate<select disabled={running} value={model?.id||''} onChange={e=>{setCandidate(+e.target.value);setPrevious(0)}}>
     {!model&&<option value="">Choose a model</option>}
     {models.map(m=><option key={m.id} value={m.id}>v{m.version}{m.promoted?' · Active':''}</option>)}
    </select></label>
    <label>Compare against<select disabled={running} value={baseline?.id||0} onChange={e=>setPrevious(+e.target.value)}>
     <option value={0}>Human only</option>
     {models.filter(m=>m.id!==model?.id).map(m=><option key={m.id} value={m.id}>v{m.version}</option>)}
    </select></label>
   </div>
   <p>{model?'Selected model v'+model.version:'Choose a trained model'} · {profile?.name} · {profile?.confidence}% default confidence · {reviewed.length} reviewed images</p>
   <p>Select up to 50 images. Check the reference grades before running. Saved Live AI rules convert reviewed marks to Q grades using enclosing boxes and 16 px squares for dots. You can enter a human grade for this comparison. Empty reviews require one.</p>
   {profile&&!profile.rules.some(r=>r.limits[3]!=null)&&<p>No Q5 limit is enabled in Live AI rules. AI grades can only reach Q4 or lower.</p>}
   <div className="grade-line">
    <button className="primary" disabled={!selected.length||!!missing||!profile||!model||running||selected.length!==chosen.length} onClick={run}>Compare {selected.length} {selected.length===1?"image":"images"}</button>
    {running?<><progress max={selected.length} value={progress}/><b role="status">{progress} / {selected.length} analysed</b>
     <button className="secondary" onClick={()=>{controller.current.abort();message('Comparison stopped.')}}>Stop</button></>:
     <span>{loading?'Loading reviewed marks…':missing?missing+' selected images need a grade or a retry.':ready.length+' graded images in this filter'}</span>}
   </div>
   {notice&&<p role="alert">{notice}</p>}
   {!!failed&&<p>{failed} reviews could not load. <button className="secondary" onClick={()=>retry(reload+1)}>Retry</button></p>}
  </section>
  {report&&!running&&<Report key={report.finished} report={report} preview={preview} download={download}/>}
  {!running&&<section className="panel">
   <div className="grade-tools">
    <input placeholder="Find image or ID" aria-label="Find reviewed image" value={search} onChange={e=>find(e.target.value)}/>
    <select aria-label="Camera channel" value={channel} onChange={e=>setChannel(e.target.value)}><option value="">All channels</option>
     {[...new Set(reviewed.map(r=>r.channel).filter(Boolean))].sort().map(c=><option key={c}>{c}</option>)}</select>
    <button className="secondary" disabled={ready.length<50} onClick={()=>{choose(sample(ready).map(r=>r.id));setOnly(true)}}>Select 50 at random</button>
    <button className="secondary" aria-pressed={only} onClick={()=>{setOnly(!only);setChannel('');find('')}}>{only?'Show all':'Selected only'}</button>
    <button className="secondary" onClick={()=>{choose([]);setOnly(false);setManual({})}}>Clear selection</button>
   </div>
   <div className="qual-list">{filtered.map(r=>{
    const ref=refs[r.id],checked=chosen.includes(r.id);
    return <div key={r.id} className={checked?'picked':''}>
     <label><input type="checkbox" aria-label={'Select image '+r.id} disabled={!eligible(r)||(!checked&&chosen.length>=50)} checked={checked}
      onChange={()=>choose(checked?chosen.filter(i=>i!==r.id):[...chosen,r.id])}/>#{r.id} · {r.channel}</label>
     <OpenPhoto src={preview(r)}><Photo loading="lazy" alt={r.original_name} src={preview(r)}/></OpenPhoto>
     <small>{ref?.error?'Load failed':ref?ref.labels||'No marks':'Loading…'}</small>
     <select disabled={!eligible(r)} aria-label={'Human grade for '+r.id} value={manual[r.id]||''}
      onChange={e=>setManual({...manual,[r.id]:+e.target.value})}>
      <option value="">{ref?.grade?'Q'+ref.grade+' from marks':'Choose grade'}</option>
      {grades.map(g=><option key={g} value={g}>Human Q{g}</option>)}
     </select>
    </div>
   })}</div>
   {!filtered.length&&<p>No reviewed images in this filter.</p>}
  </section>}
 </div>
}
