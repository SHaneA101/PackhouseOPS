import {gradingEvidence,STEM} from './stem.mjs';
import {maskedChannel,makeMask,maskedMark} from './fruitMask.mjs';
import React, {useEffect, useState} from 'react';
import {Sparkles, Check, X, RefreshCw} from 'lucide-react';
import './suggestions.css';

export function Threshold({value,onChange}){
 return <label className="threshold">
  <span>Minimum confidence <strong>{value}%</strong></span>
  <input type="range" min="5" max="95" step="1" value={value}
    aria-label="Minimum confidence" aria-valuetext={value+'%'} onChange={e=>onChange(+e.target.value)}/>
  <span aria-hidden="true"><small>5%</small><small>50%</small><small>95%</small></span>
 </label>
}

function proposedMark(s){
 if(!s.outline)return s;
 const xs=s.outline.map(p=>p[0]),ys=s.outline.map(p=>p[1]);
 const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
 return {...s,kind:'mask',x_center:(l+r)/2,y_center:(t+b)/2,width:r-l,height:b-t};
}

// Ignore near-identical boxes already recorded under the same label.
function overlaps(a,b){
 if(a.class_id!==b.class_id)return false;
 if(a.kind==='dot')return Math.abs(a.x_center-b.x_center)<=b.width/2 && Math.abs(a.y_center-b.y_center)<=b.height/2;
 const axis=(x,y,w,h)=>Math.max(0,Math.min(x+w/2,y+h/2)-Math.max(x-w/2,y-h/2));
 const area=axis(a.x_center,b.x_center,a.width,b.width)*axis(a.y_center,b.y_center,a.height,b.height);
 return area/(a.width*a.height+b.width*b.height-area)>.9;
}

export function Suggestions({api,image,models,options,configure,annotations,setAnnotations,classes,colors,busy,children}){
 const {threshold,automatic,modelId}=options;
 const [edges,showEdges]=useState(true);
 const [layout,setLayout]=useState(null);
 useEffect(()=>{
  const ctl=new AbortController();
  api('/api/images/'+image.id+'/views',{signal:ctl.signal}).then(setLayout).catch(()=>{
   if(!ctl.signal.aborted)setLayout({error:true});
  });
  return ()=>ctl.abort();
 },[image.id,api]);
 const restrict=maskedChannel(image);
 const mask=React.useMemo(()=>restrict?makeMask(layout):null,[restrict,layout]);
 const model=models.find(m=>m.id===modelId)||models.find(m=>m.promoted)||models[0];
 const [batch,setBatch]=useState(null);
 const [error,setError]=useState('');
 const [hover,focus]=useState(null);
 const [run,retry]=useState(0);
 const id=model?.id;
 useEffect(()=>{
  setBatch(null);setError('');focus(null);
  if(!id || (!automatic&&!run))return;
  const controller=new AbortController();
  // Fetch the slider's entire range once. Threshold changes stay local.
  api('/api/images/'+image.id+'/suggestions',{
   method:'POST', headers:{'Content-Type':'application/json'},
   signal:AbortSignal.any([controller.signal,AbortSignal.timeout(90000)]),
   body:JSON.stringify({model_id:id,confidence:.05})
  }).then(data=>{
   if(!controller.signal.aborted)setBatch({id,count:data.class_count,items:[...data.suggestions,...(data.stem_context||[])].map((s,i)=>({...s,n:i+1}))});
  }).catch(e=>{if(!controller.signal.aborted)setError(e.message)});
  return ()=>controller.abort();
 },[image.id,id,automatic,run,api]);

 const active=batch && batch.id===id ? batch : null;
 const candidates=React.useMemo(()=>{
  if(!active)return [];
  const items=restrict?batch.items.map(s=>maskedMark(s,image,mask)).filter(Boolean):batch.items;
  return items;
 },[active,image,mask,restrict]);
 const excluded=active?batch.items.length-candidates.length:0;
 const landmarks=candidates.filter(s=>s.class_id===STEM&&s.confidence>=threshold/100);
 const allowed=gradingEvidence(candidates.filter(s=>s.class_id!==STEM),image,[...annotations,...landmarks]);
 const pending=allowed.filter(s=>!annotations.some(a=>overlaps(a,s)||(s.outline&&overlaps(a,proposedMark(s)))))
  .map(s=>edges?proposedMark(s):{...s,outline:undefined});
 const visible=pending.filter(s=>s.confidence>=threshold/100);
 function decide(items,accept){
  if(busy||!items.length)return;
  if(accept){
   const boxes=items.map(({confidence,n,polygon,...box})=>box);
   setAnnotations(old=>[...old,...boxes]);
  }
  setBatch(previous=>({...previous,items:previous.items.filter(s=>!items.some(item=>item.n===s.n))}));
  focus(null);
 }
 return <>
  {children(visible,hover,layout,mask)}
  <section className="assistant-panel" aria-label="AI suggestions">
   <div className="assist-header">
    <h3><Sparkles size={17}/> AI suggestions</h3>
    <label><input type="checkbox" checked={edges} onChange={e=>showEdges(e.target.checked)}/> Outline defects</label>
    <label><input type="checkbox" checked={automatic} onChange={e=>{retry(0);configure({automatic:e.target.checked})}}/> Auto-suggest on open</label>
   </div>
   {restrict&&<p className="mask-status">{!layout?'Loading fruit mask…':!mask.length?
    'No matching fruit mask. Automatic suggestions are hidden.':
    'Fruit mask active · '+excluded+' background or oversized predictions excluded.'}</p>}
   {(landmarks.length>0||annotations.some(a=>a.class_id===STEM))&&<p>Stem area ignored. Only bruising and soft spots count inside the stem region.</p>}
   {!model?<p>No trained model for {image.fruit} yet. You can still draw boxes manually.</p>:<>
    <div className="assist-controls">
     <label>Local {image.fruit} model
      <select value={id} onChange={e=>{retry(0);configure({modelId:+e.target.value})}}>
       {models.map(m=><option key={m.id} value={m.id}>v{m.version}{m.promoted?' · Active':''}</option>)}
      </select>
     </label>
     <Threshold value={threshold} onChange={threshold=>configure({threshold})}/>
     <button className="secondary" disabled={!active&&!error&&(automatic||!!run)} onClick={()=>retry(r=>r+1)}>
      <RefreshCw size={14}/>{active?'Run again':error?'Retry':'Suggest defects'}
     </button>
    </div>
    <div role="status" className="assist-status">
     {error?'Could not analyse image. '+error:!active?(automatic||run?'Analysing locally…':'Select Suggest defects to analyse this image.'):
      !candidates.length?'No pending suggestions at 5% or higher.':!pending.length?'All remaining suggestions match existing marks.':
      visible.length+' of '+pending.length+' pending suggestions visible'+(!visible.length?' · Lower the threshold to see more.':'')}
    </div>
    {active&&batch.count<classes.length&&<p>This model has {batch.count} classes. Label {classes.slice(batch.count).join(', ')} manually.</p>}
    {!!visible.length&&<>
     <div className="assist-bulk">
      <button className="primary" disabled={busy} onClick={()=>decide(visible,true)}>Accept all visible ({visible.length})</button>
      <button className="secondary" disabled={busy} onClick={()=>decide(visible,false)}>Reject all visible</button>
     </div>
     <div className="assist-list">
      {visible.map(s=><div key={s.n} onMouseEnter={()=>focus(s.n)} onMouseLeave={()=>focus(null)} onFocus={()=>focus(s.n)} onBlur={()=>focus(null)}>
       <b style={{borderColor:colors[s.class_id]}}>#{s.n} {classes[s.class_id]} · {s.outline?'Mask':'Box'}</b>
       <strong>{(100*s.confidence).toFixed(1)}%</strong>
       <button className="secondary" disabled={busy} onClick={()=>decide([s],true)}><Check size={14}/>Accept</button>
       <button className="secondary" disabled={busy} onClick={()=>decide([s],false)}><X size={14}/>Reject</button>
      </div>)}
     </div>
    </>}
    <p>Dashed outlines estimate defect edges from local contrast. A box stays visible when the edge is unclear. Verify each proposal before review. Training uses enclosing boxes.</p>
   </>}
  </section>
 </>
}

export function ProposalLayer({items,hover,colors}){
 return <g pointerEvents="none" className="proposals">
  {items.map(s=>{
   const x=s.x_center-s.width/2,y=s.y_center-s.height/2;
   const color=colors[s.class_id];
   return <g key={s.n} opacity={hover&&hover!==s.n ? .45 : 1}>
    {(s.outline||s.polygon)?<polygon points={(s.outline||s.polygon).map(p=>p.join(',')).join(' ')} stroke={color}
     fill={color} fillOpacity={hover===s.n ? .18 : .06} strokeWidth="2"
     vectorEffect="non-scaling-stroke" strokeDasharray="6 4"/>:
    <rect x={x} y={y} width={s.width} height={s.height} stroke={color} fill={color}
     fillOpacity={hover===s.n ? .22 : .05} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeDasharray="6 4"/>}
   </g>
  })}
 </g>
}

// HTML labels stay legible even when a wide belt image is scaled into the canvas.
export function BoxLabels({items,annotations,hover,colors,classes}){
 const layer=React.useRef(null);
 const [size,resize]=useState({width:0,height:0});
 useEffect(()=>{
  const observer=new ResizeObserver(([entry])=>resize(entry.contentRect));
  observer.observe(layer.current);
  return ()=>observer.disconnect();
 },[]);
 const used=[];
 function label(box,key,text,width,highlight){
  const left=Math.max(0,Math.min(size.width-width,(box.x_center-box.width/2)*size.width));
  const y=(box.y_center-box.height/2)*size.height-(box.kind==='dot'?9:0);
  let top=Math.max(0,Math.min(size.height-19,y-19));
  const collides=t=>used.some(r=>r.x<left+width && r.end>left && Math.abs(r.y-t)<19);
  while(collides(top)&&top+38<=size.height)top+=19;
  if(collides(top)&&!highlight)return null;
  used.push({x:left,end:left+width,y:top});
  return <span key={key} style={{left,top,background:colors[box.class_id],opacity:hover&&!highlight ? .4 : 1}}>{text}</span>
 }
 return <div ref={layer} className="box-labels">
  {items.map(s=>label(s,'ai'+s.n,'#'+s.n+' · '+(s.confidence*100).toFixed(1)+'%',85,hover===s.n))}
  {annotations.map((a,i)=>!a.hiddenByMask&&label(a,i,classes[a.class_id],116,false))}
 </div>
}
