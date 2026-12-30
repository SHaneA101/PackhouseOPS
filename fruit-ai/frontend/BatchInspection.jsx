import {Photo} from './packhouse.jsx';
import React,{useState,useEffect,useMemo,useRef} from 'react';
import {Download,Play} from 'lucide-react';
import {exampleAI,loadProfile} from './grading.mjs';
import {comparePhoto,score,pct,grade,csv} from './batchScore.mjs';
import {predictPhoto} from './batchPredict.mjs';
import {Threshold} from './Suggestions.jsx';
import './batch.css';

function Metric({title,value,detail}){
 return <div><small>{title}</small><b>{value}</b><span>{detail}</span></div>
}
const pageSize=20;
function download(rows,classes,profile,model){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([csv(rows,classes,profile,model)],{type:'text/csv;charset=utf-8'}));
 a.download=profile.fruit+'-v'+model.version+'-'+profile.confidence+'pct.csv';
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

function Report({batch,classes,base,preview,onOpen,library}){
 const [threshold,setThreshold]=useState(base.confidence);
 const [channel,setChannel]=useState('');
 const [exclude,setExclude]=useState(false);
 const [filter,setFilter]=useState('all');
 const [page,setPage]=useState(0);
 const [find,setFind]=useState('');
 const profile=useMemo(()=>({...base,confidence:threshold}),[base,threshold]);
 const all=useMemo(()=>batch.rows.map(r=>comparePhoto(r,profile)),[batch,profile]);
 const rows=all.filter(r=>(!channel||channel===r.channel)&&(!exclude||r.seen===false));
 const m=score(rows);
 const max=Math.max(0,...rows.map(r=>Math.max(0,...(r.detections||[]).map(d=>d.confidence))));
 const filters={
  all:['All photos',()=>true],unreviewed:['Unreviewed',r=>!r.reviewed],
  reviewed:['Human reviewed',r=>r.reviewed],positive:['Human defects',r=>r.reference?.length],
  duplicate:['Near-identical boxes',r=>r.location.duplicates>0],mismatch:['Class differences',r=>r.matches===false],graded:['AI graded',r=>!!r.ai.grade],
  review:['AI needs review',r=>!r.ai.grade&&!r.error],failed:['Errors',r=>!!r.error]
 };
 const visible=rows.filter(r=>filters[filter][1](r)&&
  (r.id+' '+r.original_name).toLowerCase().includes(find.trim().toLowerCase()));
 const hasHistory=all.some(r=>r.seen!=null);
 const last=Math.max(0,Math.ceil(visible.length/pageSize)-1);
 const start=Math.min(last,page)*pageSize;
 const change=setter=>value=>{setter(value);setPage(0)};
 const channelNames=[...new Set(all.map(r=>r.channel).filter(Boolean))].sort();
 const defectNames=ids=>ids.map(i=>classes[i]).join(', ');
 return <>
  <section className="panel batch-settings">
   <div>
    <h3>{batch.rows.length} photos · Model v{batch.model.version}</h3>
    <p>{new Date(batch.started).toLocaleString()} · {base.name} · {new Set(all.map(r=>r.capture)).size} capture IDs</p>
    <label>Channel <select value={channel} onChange={e=>change(setChannel)(e.target.value)}>
     <option value="">All channels</option>{channelNames.map(c=><option key={c}>{c}</option>)}
    </select></label>
    {hasHistory&&<button className="secondary" aria-pressed={exclude} onClick={()=>change(setExclude)(!exclude)}>
      {exclude?'✓ ':''}Exclude model dataset captures</button>}
   </div>
   <div><Threshold value={threshold} onChange={change(setThreshold)}/>
    <p>Comparison only · Saved grading rules stay unchanged.</p>
    <button className="secondary" onClick={()=>change(setThreshold)(base.confidence)}>Saved {base.confidence}%</button>
    <button className="secondary" onClick={()=>change(setThreshold)(5)}>Explore 5%</button>
   </div>
  </section>
  <div className="batch-metrics">
   <Metric title="AI graded" value={m.graded+' / '+m.complete} detail={(m.complete-m.graded)+' need review · '+(rows.length-m.complete)+' errors'}/>
   <Metric title="Human reviewed" value={m.reviewed} detail={m.positive+' with defects · '+(m.reviewed-m.positive-m.empty)+' healthy only · '+m.empty+' empty'}/>
   <Metric title="Defect recall" value={pct(m.tp,m.tp+m.fn)} detail={m.tp+' of '+(m.tp+m.fn)+' marked photo–class pairs found'}/>
   <Metric title="Defect precision" value={pct(m.tp,m.tp+m.fp)} detail={m.tp+' of '+(m.tp+m.fp)+' predicted pairs confirmed'}/>
  </div>
  <section className="panel">
   <h3>AI vs human annotations</h3>
   <p>Scores use reviewed photos only. A match means the same defect class appears on the same photo. Repeated views of that class count once. Location scores below compare individual marks.</p>
   <div className="batch-facts">
    <div>Photos with a matching defect class <b>{m.hit} / {m.positive}</b></div>
    <div>Exact matches with marked defects <b>{m.positiveExact} / {m.positive}</b></div>
    <div>Agreement with derived Q grade <b>{m.comparable?m.agree+' / '+m.comparable:'N/A'}</b></div>
   </div>
   <details><summary>Locations · {m.locations} of {m.marks} human defect marks matched ({pct(m.locations,m.marks)})</summary>
    <p>{m.locations} of {m.predictions} predicted defect locations matched. A prediction must match the class and cover a dot or have at least 50% intersection over union with a box. Each mark counts once.</p>
    {m.duplicates>0&&<p>{m.duplicates} saved boxes are nearly identical to predictions (at least 99.9% overlap). They may include accepted AI suggestions. Verify them independently.</p>}
   </details>
   <p>Reviewed photos have labels, not signed-off Q grades. Derived Q uses your rules on marked boxes and a 16 px square for dots. Empty reviews have no derived grade. Only {m.comparable} photos have both grades.</p>
   <div className="batch-alert" role="status">Highest retained confidence · {(max*100).toFixed(1)}%.
    {m.graded===0?' No qualifying prediction. Review is not a healthy grade.':''}
    {all[0]?.classCount<classes.length?' This model cannot detect '+classes.slice(all[0].classCount).join(', ')+'.':''}
    {hasHistory&&!exclude?' Use the exclusion filter to omit training and validation captures.':!hasHistory?' Model dataset overlap unknown.':''}
   </div>
   <details><summary>Defect breakdown and grade distribution</summary>
    <div className="batch-grades">{[1,2,3,4,5].map(q=><span key={q}>Q{q} · {rows.filter(r=>r.ai.grade===q).length}</span>)}</div>
    <table><thead><tr><th>Defect</th><th>Found</th><th>Missed</th><th>Extra</th><th>Recall</th></tr></thead>
     <tbody>{Object.entries(m.perClass).map(([id,c])=><tr key={id}><td>{classes[id]}</td><td>{c.tp}</td><td>{c.fn}</td><td>{c.fp}</td><td>{pct(c.tp,c.tp+c.fn)}</td></tr>)}</tbody>
    </table>
   </details>
  </section>
  <section className="panel">
   <div className="batch-tools">
    <h3>Photo results · {visible.length}</h3>
    <select aria-label="Filter photo results" value={filter} onChange={e=>change(setFilter)(e.target.value)}>
     {Object.entries(filters).map(([k,[label]])=><option key={k} value={k}>{label}</option>)}
    </select>
    <input placeholder="Find photo or ID" aria-label="Find photo" value={find} onChange={e=>change(setFind)(e.target.value)}/>
    <button className="secondary" disabled={!visible.length} onClick={()=>download(visible,classes,profile,batch.model)}><Download size={14}/> Export CSV</button>
   </div>
   <div className="batch-table"><table>
    <thead><tr><th>Photo</th><th>AI grade</th><th>AI evidence</th><th>Human marks</th><th>Derived Q</th><th>Class match</th></tr></thead>
    <tbody>{visible.slice(start,start+pageSize).map(r=>{
     const item=library.find(x=>x.filename===r.filename);
     const best=Math.max(0,...(r.detections||[]).map(d=>d.confidence));
     return <tr key={r.id}><td><button className="batch-link" disabled={!item} onClick={()=>onOpen(item)} title={'Open '+r.original_name+' in Annotation Studio'}>
      <Photo alt="" loading="lazy" src={preview(r)}/><span>#{r.id} · {r.channel||r.fruit}<small>{r.capture}</small></span>
     </button></td>
     <td><strong>{r.error?'Error':grade(r.ai.grade)}</strong></td>
     <td>{r.error||defectNames(r.predicted)||(r.visible.length?'Healthy':'No qualifying detection')}<small>{best?'Peak '+(best*100).toFixed(1)+'%':'No retained prediction'}</small></td>
     <td>{!r.reviewed?'Unreviewed':defectNames(r.reference)||(r.marks.length?'Healthy':'No marks')}</td>
     <td>{r.inferred?grade(r.inferred):'—'}</td>
     <td>{r.matches==null?'—':!r.predicted.length&&!r.reference.length?'No defects recorded':r.matches?'Match':'Different'}</td></tr>
    })}</tbody>
   </table></div>
   <div className="batch-tools"><button className="secondary" disabled={!start} onClick={()=>setPage(page-1)}>Previous</button>
    <span>{visible.length?start+1:0}–{Math.min(start+pageSize,visible.length)} of {visible.length}</span>
    <button className="secondary" disabled={page>=last} onClick={()=>setPage(page+1)}>Next</button>
    <small>Select a photo to check it in Annotation Studio.</small></div>
  </section>
 </>
}

export default function BatchInspection({fruit,library,api,classes,preview,onOpen,models}){
 const [batch,setBatch]=useState(null),[status,message]=useState('Loading saved results…');
 const [progress,report]=useState(null);
 const controller=useRef(null);
 const model=models.find(m=>m.promoted);
 const base=useMemo(()=>{try{return loadProfile(exampleAI(fruit,classes))}catch{return null}},[fruit,classes]);
 useEffect(()=>{
  const ctl=new AbortController();controller.current=ctl;
  let local=null;
  try{local=JSON.parse(localStorage.getItem('pack.batch.'+fruit))}catch{}
  api('/files/batches/'+fruit+'.json',{cache:'no-store',signal:ctl.signal}).catch(()=>null).then(run=>{
   if(ctl.signal.aborted)return;
   const latest=local?.finished&&(!run||local.finished>run.started)?local:run;
   if(!latest){message('No saved batch available. Run a comparison below.');return}
   setBatch(latest);
   message(latest.finished?'Saved comparison · Labels reflect the run date.':'Partial run. Reopen to refresh.');
  });
  return ()=>controller.current?.abort();
 },[fruit,api]);
 async function run(){
  controller.current?.abort();
  const ctl=new AbortController();controller.current=ctl;
  const {signal}=ctl;
  const start=new Date().toISOString();
  const rows=[];
  report(0);message('Keep this page open. Labels and review status will not change.');
  try{
   const photos=await api('/api/images?fruit='+fruit,{signal});
   const seen=new Set(batch?.model.version===model.version?batch.rows.filter(r=>r.seen).map(r=>r.capture):[]);
   for(const image of photos){
    if(signal.aborted)return;
    const row={...image,marks:[],seen:seen.size?seen.has(image.capture):null};
    try{
     if(image.reviewed){
      const boxes=await api('/api/images/'+image.id+'/annotations',{signal});
      row.marks=boxes.map(b=>({class_id:b.class_id,xc:b.x_center,yc:b.y_center,w:b.width,h:b.height}));
     }
     Object.assign(row,await predictPhoto(api,image,model,signal));
    }catch(e){if(signal.aborted)return;row.error=e.message}
    rows.push(row);report(rows.length);
   }
   const next={fruit,model,started:start,finished:new Date().toISOString(),rows,total:photos.length};
   setBatch(next);message('Complete. Export the results before leaving this page.');
   try{localStorage.setItem('pack.batch.'+fruit,JSON.stringify(next));message('Comparison saved in this browser.')}catch{}
  }catch(e){message(e.message)}
  finally{report(null)}
 }
 if(!base)return <p>Check the saved grading rules before comparing photos.</p>;
 return <section className="batch">
  <div className="batch-tools"><div><h3>AI vs human review</h3><p>{status}</p></div>
   {progress===null?<button className="primary" disabled={!model||!library.length} onClick={run}><Play size={14}/>Run all {library.length} photos</button>:
    <><progress max={library.length} value={progress}/><span>{progress} / {library.length}</span><button className="secondary" onClick={()=>{controller.current.abort();message('Stopped. Previous results retained.')}}>Stop</button></>}
  </div>
  {!model&&<p>Promote a model for this project before running a batch.</p>}
  {batch&&<Report key={batch.started} batch={batch} classes={classes} base={base} preview={preview} onOpen={onOpen} library={library}/>}
 </section>
}
