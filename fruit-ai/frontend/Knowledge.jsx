import React,{useEffect,useState} from 'react';
import Protocol,{ProtocolChecks} from './Protocol.jsx';
import {ExternalLink,BookOpen} from 'lucide-react';
import {gradingEvidence} from './stem.mjs';
import {topics,examplesFor,cropFor,reviewFlag,rgbFor} from './knowledge.mjs';
import {Crop} from './CameraViews.jsx';
import {exampleAI,loadProfile} from './grading.mjs';
import {reference} from './qualifier.mjs';
import './knowledge.css';

export function Guidance({topic}){
 return <div className="kc-guide">
  <b>Review check</b><p>{topic.check}</p>
  <a href={topic.source} target="_blank" rel="noreferrer">{topic.link} <ExternalLink size={13}/></a>
 </div>
}

export default function Knowledge(props){
 const [handling,show]=useState(false);
 if(props.fruit!=='plum')return <Library {...props}/>;
 return <>
  <div className="grade-tabs" role="group" aria-label="Knowledge sections">
   <button aria-pressed={!handling} onClick={()=>show(false)}>Plum disorders</button>
   <button aria-pressed={handling} onClick={()=>show(true)}>Stone fruit protocols</button>
  </div>
  <div hidden={!handling}><Protocol classes={props.classes}/></div>
  {!handling&&<Library {...props}/>}
 </>
}

function Library({fruit,library,classes,api,preview,open,navigate,grade,topic,pick}){
 const [variety,filter]=useState('');
 const [marks,setMarks]=useState(null);
 const [retry,refresh]=useState(0);
 const [rgb,setRGB]=useState(false);
 const [page,go]=useState(0);
 const reviewed=library.filter(r=>r.fruit==='plum'&&r.reviewed);
 const ids=reviewed.map(r=>r.id).join(',');
 useEffect(()=>{
  if(fruit!=='plum')return;
  const ctl=new AbortController(),queue=reviewed.slice(),out={};
  setMarks(null);
  async function worker(){
   while(queue.length&&!ctl.signal.aborted){
    const row=queue.shift();
    try{out[row.id]=gradingEvidence(await api('/api/images/'+row.id+'/annotations',{signal:ctl.signal}),row)}
    catch{if(!ctl.signal.aborted)out[row.id]=null}
   }
  }
  Promise.all(Array.from({length:4},worker)).then(()=>{if(!ctl.signal.aborted)setMarks(out)});
  return ()=>ctl.abort();
 },[fruit,ids,retry]);
 if(fruit!=='plum')return <div className="panel"><h3>Plum references</h3><p>Switch to the Plum project to use this Hortgro library. These references do not cover citrus.</p></div>;
 const varieties=[...new Set(topics.flatMap(t=>t.varieties||[]))].sort();
 const visible=topics.filter(t=>!variety||t.varieties?.includes(variety));
 const current=visible.includes(topic)?topic:visible[0];
 const examples=t=>examplesFor(reviewed,marks||{},t.id);
 const items=examples(current),failed=Object.values(marks||{}).filter(v=>!v).length;
 const start=Math.min(page,Math.max(0,Math.ceil(items.length/8)-1))*8;
 let rules;
 try{rules=loadProfile(exampleAI(fruit,classes))}catch{}
 const rule=rules?.rules.find(r=>r.index===current.id);
 const unreviewed=library.find(r=>r.fruit===fruit&&!r.reviewed);
 return <div className="kc">
  <section className="panel kc-nav">
   <h3><BookOpen size={17}/> Plum disorders</h3>
   <label>Cultivar in reference<select value={variety} onChange={e=>{
    filter(e.target.value);go(0);
    if(e.target.value)pick(topics.find(t=>t.varieties?.includes(e.target.value)));
   }}><option value="">All references</option>{varieties.map(v=><option key={v}>{v}</option>)}</select></label>
   {visible.map(t=><button key={t.name} aria-pressed={t===current} onClick={()=>{pick(t);go(0)}}>
    {t.name}<small>{t.id?(marks?examples(t).length:'…'):t.internal?'Internal':'Guide'}</small>
   </button>)}
   <p>Counts show reviewed images by PACK OS class. Cultivar filters apply only to the reading list.</p>
  </section>
  <div>
   <section className="panel">
    <div className="grade-line"><h3>{current.name}</h3>
     <span className="grade-tag">{current.id?'Label · '+classes[current.id]:current.internal?'Internal check':'Reference only'}</span></div>
    <p>{current.cue}</p>
    {current.varieties&&<p>Featured cultivars · {current.varieties.join(' · ')}</p>}
    <Guidance topic={current}/>
    <ProtocolChecks id={current.id} name={current.name}/>
    {current.id&&<>
     <div className="grade-line"><b>Severity under your grading rules</b>
      <button className="secondary" onClick={()=>grade('ai')}>Edit Q1–Q5 rules</button></div>
     {rule?<><div className="kc-limits"><span>Q1 <b>Base</b></span>{rule.limits.map((n,i)=><span key={i}>Q{i+2} <b>{n===null?'Off':'≥ '+n+' px²'}</b></span>)}</div>
      <p>{rules.name} · Largest marked area per class. Dots use a 16 px square and masks use enclosing boxes. These limits come from PACK OS.</p></>:<p>Check the grading profile before assigning severity.</p>}
    </>}
   </section>
   {current.id&&<section className="panel">
    <div className="grade-line"><h3>Reviewed examples · {classes[current.id]}</h3>
     {unreviewed&&<button className="primary" onClick={()=>open(unreviewed,false,current.id)}>Label next image</button>}</div>
    {!!items.length&&<button className="secondary" aria-pressed={rgb} onClick={()=>setRGB(!rgb)}>{rgb?'Show labelled channels':'Preview matching RGB'}</button>}
    <p>Each crop shows the first matching mark. {rgb?'RGB is shown where available. Open a crop to edit the original channel. ':''} Q indicates the grade for this class on the image. Check the diagnosis in Annotation Studio before using a label for training.</p>
    {!marks?<p role="status">Reading local annotations…</p>:!items.length?<p>No reviewed examples for this class yet.</p>:<>
     <div className="kc-grid">{items.slice(start,start+8).map(({row,found})=>{
      const q=rules&&reference(row,found,rules);
      const source=(rgb&&rgbFor(library,row))||row;
      const flag=found.map(mark=>reviewFlag(row,marks[row.id],mark)).find(Boolean);
      return <button key={row.id} title={row.original_name} onClick={()=>open(row,true,current.id)}>
       <span><Crop area={cropFor(row,found[0])} src={preview(source)} alt={row.original_name}/></span>
       <b>#{row.id} · {row.channel||'Image'}{source!==row?' → RGB':''}</b>
       <small>{found.length} {found.length===1?'mark':'marks'} {q?'· Q'+q:''}</small>
       {flag&&<strong style={{color:'var(--green)',fontSize:12}}>{flag}</strong>}
      </button>
     })}</div>
     <div className="grade-line"><button className="secondary" disabled={!start} onClick={()=>go(start/8-1)}>Previous</button>
      {start+1}–{Math.min(items.length,start+8)} of {items.length}
      <button className="secondary" disabled={start+8>=items.length} onClick={()=>go(start/8+1)}>Next</button></div>
    </>}
    {!!failed&&<p>{failed} images could not load. <button className="secondary" onClick={()=>refresh(retry+1)}>Retry</button></p>}
   </section>}
   <section className="panel">
    <h3>Train and compare</h3>
    <p>Save marks and mark the image reviewed. Training uses reviewed local images across all classes. Keep a separate set of unseen captures for an independent evaluation.</p>
    <div className="grade-tools">
     <button className="secondary" onClick={()=>navigate('Dataset Manager')}>Choose images</button>
     <button className="secondary" onClick={()=>navigate('AI Training')}>Open training</button>
     <button className="secondary" onClick={()=>grade('qualifier')}>Compare models</button>
    </div>
    <p>Sources link to Hortgro and Hortgro Science. The disorder guide requires written permission to reproduce its photographs. Only your local images appear here.</p>
   </section>
  </div>
 </div>
}
