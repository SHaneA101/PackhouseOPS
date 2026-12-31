import WebsiteLearning from './WebsiteLearning.jsx';
import {Globe,SlidersHorizontal} from 'lucide-react';
import {Photo,api as packhouseApi} from './packhouse.jsx';
import {ProtocolChecks} from './Protocol.jsx';
import {STEM,isDamageAtStem,gradingEvidence} from './stem.mjs';
import Knowledge,{Guidance} from './Knowledge.jsx';
import {topics} from './knowledge.mjs';
import {BookOpen} from 'lucide-react';
import BatchInspection from './BatchInspection.jsx';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import Grading,{setArchive} from './Grading.jsx';
import LiveInspection from './LiveInspection.jsx';
import CameraViews,{Crop} from './CameraViews.jsx';
import {Suggestions,ProposalLayer,BoxLabels} from './Suggestions.jsx';
import React,{useEffect,useState} from 'react';import{createRoot}from'react-dom/client';import{Apple,BrainCircuit,Database,FlaskConical,ImagePlus,Layers3,Eye,Sun,Moon,Upload,Play,Check,Boxes,Activity,ShieldCheck,Save}from'lucide-react';import'./style.css';
const api=packhouseApi;
const classes=['Healthy','Light defect','Dark defect','Rot','Crack / split','Scar / skin damage','Insect damage','Sunburn','Stem area','Bruising','Soft spots','DOUBLES'];
// TIFF originals have matching JPEGs for browser display.
function imageUrl(image){
 return image.url.replace(/^\/files\/images\/([^/]+)\.tiff?$/i,'/files/previews/$1.jpg')
}
const defectColors=['#35d07f','#55c7ff','#3878ff','#ff5268','#ff9f43','#d58cff','#f2d34f','#ff7eb6','#2dd4bf','#c4a0ff','#ff927d','#b8ee28'];
function AnnotationCanvas({createMask,busy,navigation,savedShapes,tool,changeTool,borderLayer,area,image,annotations,setAnnotations,classNames,activeClass,proposals,hover}){
 const [fullZoom,setFullZoom]=useState(1),[selected,setSelected]=useState(-1),[draft,setDraft]=useState(null),[drag,setDrag]=useState(null);
 const [trace,setTrace]=useState(null),[maskError,setMaskError]=useState('');
 const [tolerance,setTolerance]=useState(()=>Number(localStorage.getItem('pack.maskTolerance'))||5);
 const {zoom=fullZoom,setZoom=setFullZoom,step}=navigation||{};
 useEffect(()=>{
  if(!step||draft||drag||trace||busy)return;
  const navigate=e=>{
   if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||
      e.target.isContentEditable||e.target.closest?.('input,select,textarea,[role="slider"]'))return;
   if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
   e.preventDefault();
   step(e.key==='ArrowLeft'?-1:1);
  };
  window.addEventListener('keydown',navigate);
  return ()=>window.removeEventListener('keydown',navigate);
 },[step,draft,drag,trace,busy]);
 const svgRef=React.useRef(null);
 const clipId=React.useId().replace(/[^a-z0-9]/gi,'');
 const drawOver=a=>a.class_id===STEM&&isDamageAtStem(activeClass);
 const marks=annotations.map((a,i)=>savedShapes&&!savedShapes[i]?{...a,hiddenByMask:true}:a);
 const point=e=>{const r=svgRef.current.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))}};
 const downBg=e=>{
  if(busy||e.target!==svgRef.current||e.button!==0||!e.isPrimary)return;
  const p=point(e);
  setMaskError('');
  if(tool==='mask'){
   setSelected(-1);
   setTrace([p]);
   svgRef.current.setPointerCapture(e.pointerId);
   return;
  }
  if(tool==='dot'){
   setAnnotations(old=>[...old,{kind:'dot',class_id:activeClass,x_center:p.x,y_center:p.y,width:0,height:0}]);
   setSelected(annotations.length);
   return;
  }
  setSelected(-1);
  setDraft({x:p.x,y:p.y,w:0,h:0});
  svgRef.current.setPointerCapture(e.pointerId);
 };
 const downBox=(e,i,mode='move')=>{e.stopPropagation();const p=point(e);setSelected(i);setDrag({i,mode,start:p,original:{...annotations[i]}});svgRef.current.setPointerCapture(e.pointerId)};
 const move=e=>{
  if(trace){
   const p=point(e),last=trace.at(-1),r=svgRef.current.getBoundingClientRect();
   if(Math.hypot((p.x-last.x)*r.width,(p.y-last.y)*r.height)>=2)setTrace([...trace,p]);
   return;
  }
  if(draft){const p=point(e);setDraft(d=>({...d,w:p.x-d.x,h:p.y-d.y}));return}if(!drag)return;const p=point(e),dx=p.x-drag.start.x,dy=p.y-drag.start.y;setAnnotations(old=>old.map((a,i)=>{if(i!==drag.i)return a;let b={...drag.original};if(drag.mode==='move'){b.x_center=Math.max(b.width/2,Math.min(1-b.width/2,b.x_center+dx));b.y_center=Math.max(b.height/2,Math.min(1-b.height/2,b.y_center+dy))}else{const left=b.x_center-b.width/2,top=b.y_center-b.height/2;const right=Math.max(left+.01,Math.min(1,left+b.width+dx));const bottom=Math.max(top+.01,Math.min(1,top+b.height+dy));b.width=right-left;b.height=bottom-top;b.x_center=left+b.width/2;b.y_center=top+b.height/2}return b}))};
 const up=async e=>{
  if(trace){
   setTrace(null);
   const points=trace.length<3?[trace[0]]:[...trace,point(e)];
   const full=points.map(({x,y})=>area?
    [area.x+area.w*Math.min(.999999,x),area.y+area.h*Math.min(.999999,y)]:[x,y]);
   try{
    await createMask(full,tolerance,activeClass);
    setSelected(annotations.length);
   }catch(err){setMaskError(err.message)}
   return;
  }
  if(draft){const x=Math.min(draft.x,draft.x+draft.w),y=Math.min(draft.y,draft.y+draft.h),w=Math.abs(draft.w),h=Math.abs(draft.h);if(w>.008&&h>.008){setAnnotations(a=>[...a,{class_id:activeClass,x_center:x+w/2,y_center:y+h/2,width:w,height:h}]);setSelected(annotations.length)}setDraft(null)}setDrag(null)};
 const del=()=>{if(selected>=0){setAnnotations(a=>a.filter((_,i)=>i!==selected));setSelected(-1)}};
 React.useEffect(()=>{const k=e=>{if((e.key==='Delete'||e.key==='Backspace')&&selected>=0&&!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)){e.preventDefault();del()}};window.addEventListener('keydown',k);return()=>window.removeEventListener('keydown',k)},[selected,annotations]);
 return <div className="annotator">
  <div className="mark-tools">
   <div role="group" aria-label="Annotation tool">
    <button aria-pressed={tool==='dot'} onClick={()=>changeTool('dot')}>● Dot</button>
    <button aria-pressed={tool==='box'} onClick={()=>changeTool('box')}>□ Box</button>
    <button aria-pressed={tool==='mask'} onClick={()=>changeTool('mask')}>⬡ Mask</button>
   </div>
   <span><i style={{background:defectColors[activeClass]}}/>{classNames[activeClass]}</span>
  </div>
  {tool==='mask'&&<div className="mask-settings">
   <label>Click tolerance <input type="range" min="1" max="60" value={tolerance}
    onChange={e=>{setTolerance(+e.target.value);localStorage.setItem('pack.maskTolerance',e.target.value)}}/> {tolerance}</label>
   <span role="status">{busy?'Working…':maskError||'Higher tolerance includes more shades.'}</span>
  </div>}
  <div className="canvas-toolbar"><span>{tool==='mask'?'CLICK INSIDE A DEFECT OR DRAG TO TRACE ITS EDGE':tool==='dot'?'CLICK TO MARK · DRAG A DOT TO MOVE':'DRAG TO DRAW · DRAG A BOX TO MOVE · CORNER TO RESIZE'}</span><div><button onClick={()=>setZoom(z=>Math.max(.5,z-.25))}>−</button><b>{Math.round(zoom*100)}%</b><button onClick={()=>setZoom(z=>Math.min(3,z+.25))}>+</button><button onClick={()=>setZoom(1)}>Fit</button></div></div>
  <div className={step?'rotation-view':undefined}>
   {step&&<button type="button" className="rotation-arrow" title="Previous rotation (←)" aria-label="Previous rotation" aria-keyshortcuts="ArrowLeft" disabled={!!draft||!!drag||!!trace||busy} onClick={()=>step(-1)}><ChevronLeft size={26}/></button>}
  <div className="canvas-scroll"><div className={area?'canvas-stage focus-view':'canvas-stage'} style={{width:area?'min('+zoom*100+'%, '+zoom*455+'px)':zoom*100+'%',aspectRatio:(image.width*(area?.w||1))/(image.height*(area?.h||1))}}>
   <Crop src={imageUrl(image)} alt={image.original_name} area={area}/>
   {borderLayer}
   <svg ref={svgRef} viewBox="0 0 1 1" preserveAspectRatio="none" onPointerDown={downBg} onPointerMove={move} onPointerUp={up} onPointerCancel={()=>{setTrace(null);setDraft(null);setDrag(null)}}>
    {savedShapes&&<defs>{savedShapes.map((shape,i)=>shape?.polygon&&<clipPath id={clipId+'shape'+i} key={i}>
     <polygon points={shape.polygon.map(p=>p.join(',')).join(' ')}/></clipPath>)}</defs>}
    {marks.map((a,i)=>{if(a.kind==='dot'||a.kind==='mask'||a.hiddenByMask)return null;const color=defectColors[a.class_id]||'#fff',x=a.x_center-a.width/2,y=a.y_center-a.height/2;return <g key={i}><rect clipPath={savedShapes?.[i]?.polygon?'url(#'+clipId+'shape'+i+')':undefined} x={x} y={y} width={a.width} height={a.height} fill={color} fillOpacity=".12" pointerEvents={drawOver(a)?'none':tool==='box'?'all':'stroke'} stroke={color} strokeWidth=".003" onPointerDown={e=>downBox(e,i)}/>{selected===i&&<circle cx={x+a.width} cy={y+a.height} r=".012" fill={color} stroke="#fff" strokeWidth=".003" onPointerDown={e=>downBox(e,i,'resize')}/>}</g>})}
    {marks.map((a,i)=>a.kind==='mask'&&<polygon key={'mask'+i} className="defect-mask" pointerEvents={drawOver(a)?'none':undefined}
     points={a.outline.map(p=>p.join(',')).join(' ')} fill={defectColors[a.class_id]} fillOpacity={selected===i ? .32 : .18}
     stroke={defectColors[a.class_id]} strokeWidth={selected===i?3:2} strokeLinejoin="round"
     vectorEffect="non-scaling-stroke" style={{cursor:'pointer'}} onPointerDown={e=>{e.stopPropagation();setSelected(i)}}>
     <title>{classNames[a.class_id]} mask</title>
    </polygon>)}
    {trace&&<polyline points={trace.map(p=>[p.x,p.y].join(',')).join(' ')} fill={defectColors[activeClass]}
     fillOpacity=".18" stroke="#fff" strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
    <ProposalLayer items={proposals} hover={hover} colors={defectColors}/>
    {marks.map((a,i)=>!a.hiddenByMask&&a.kind==='dot'&&
     <g className="defect-point" pointerEvents={drawOver(a)?'none':undefined} key={'dot'+i} transform={`translate(${a.x_center} ${a.y_center})`}
       onPointerDown={e=>downBox(e,i)} strokeLinecap="round">
      <title>{classNames[a.class_id]}</title>
      {selected===i&&<path d="M0 0h.000001" vectorEffect="non-scaling-stroke" stroke="#fff" strokeWidth="18"/>}
      <path d="M0 0h.000001" vectorEffect="non-scaling-stroke" stroke="#0a1625" strokeWidth="14"/>
      <path d="M0 0h.000001" vectorEffect="non-scaling-stroke" stroke={defectColors[a.class_id]} strokeWidth="10"/>
     </g>)}
    {draft&&<rect x={Math.min(draft.x,draft.x+draft.w)} y={Math.min(draft.y,draft.y+draft.h)} width={Math.abs(draft.w)} height={Math.abs(draft.h)} fill="#55c7ff" fillOpacity=".15" stroke="#55c7ff" strokeWidth=".003" strokeDasharray=".01 .006"/>}
   </svg>
   <BoxLabels items={proposals} annotations={marks} hover={hover} colors={defectColors} classes={classNames}/>
  </div></div>
   {step&&<button type="button" className="rotation-arrow" title="Next rotation (→)" aria-label="Next rotation" aria-keyshortcuts="ArrowRight" disabled={!!draft||!!drag||!!trace||busy} onClick={()=>step(1)}><ChevronRight size={26}/></button>}
  </div>
  <div className="canvas-footer">
   {step&&<b className="rotation-index" aria-live="polite">{navigation.label}</b>}<span>{annotations.length} annotation(s) · Selected: {selected<0?'none':classNames[annotations[selected]?.class_id]}</span>
   {annotations[selected]&&<select aria-label={annotations[selected].kind==='dot'?'Selected dot class':annotations[selected].kind==='mask'?'Selected mask class':'Selected box class'} value={annotations[selected].class_id}
    onChange={e=>{const id=+e.target.value;setAnnotations(old=>old.map((a,i)=>i===selected?{...a,class_id:id}:a))}}>
    {classNames.map((name,i)=><option key={i} value={i}>{name}</option>)}
   </select>}
   <button className="secondary" disabled={selected<0} onClick={del}>Delete selected</button></div>
 </div>
}

function App(){const[fruit,F]=useState('plum'),[page,P]=useState(()=>{const tab=decodeURIComponent(location.hash.slice(1));return ['Overview','Dataset Manager','Annotation Studio','Knowledge Centre','Website Learning','AI Training','Model Registry','Grading Engine','AI Sensitivity','Live Inspection'].includes(tab)?tab:'Overview'}),[theme,T]=useState(()=>localStorage.getItem('packhouseTheme')==='dark'?'dark':'light'),[imgs,I]=useState([]),[jobs,J]=useState([]),[models,M]=useState([]),[stats,S]=useState({}),[sel,Sel]=useState(null),[anns,A]=useState([]),[cid,C]=useState(1),[box,B]=useState({x_center:.5,y_center:.5,width:.2,height:.2}),[epochs,E]=useState(50),[size,Z]=useState('n'),[msg,Q]=useState('');
const [topic,pick]=useState(topics[0]);
const [gradingTab,setGradingTab]=useState(null);
const hint=fruit==='plum'&&topics.find(t=>t.id===cid);
const [compare,setCompare]=useState(false);
const [showReviewed,setShowReviewed]=useState(false);
const [queue,setQueue]=useState(null);
const reviewedCount=imgs.filter(x=>x.reviewed).length;
const gallery=imgs.filter(x=>x.reviewed===showReviewed);
// The open photo stays on screen after review. Keep its place in the original
// queue so Next can skip completed work even after the list refreshes.
const sequence=sel?imgs.filter(x=>x.id===sel.id||queue===null||x.reviewed===queue):[];
const cursor=sequence.findIndex(x=>x.id===sel?.id);
const previousPhoto=cursor>0?sequence[cursor-1]:null;
const nextPhoto=cursor>=0?sequence[cursor+1]:null;
const [frames,setFrames]=useState(false);
const [dotPx,setDotPx]=useState(16);
const [tool,setTool]=useState(()=>['box','mask'].includes(localStorage.getItem('pack.markTool'))?localStorage.getItem('pack.markTool'):'dot');
function changeTool(next){setTool(next);localStorage.setItem('pack.markTool',next)}
const [options,setOptions]=useState({automatic:true,threshold:35,modelId:null});
const configure=patch=>setOptions(prev=>({...prev,...patch}));
const activeModel=models.find(m=>m.fruit===fruit&&m.promoted);
const [scratch,setScratch]=useState(true);
useEffect(()=>{
 const change=()=>{const target=decodeURIComponent(location.hash.slice(1)); if(nav.some(([n])=>n===target))P(target)};
 window.addEventListener('hashchange',change);
 return ()=>window.removeEventListener('hashchange',change);
},[]);
const fruitModels=models.filter(m=>m.fruit===fruit);
const edit=change=>{setFailure('');A(change)};
const refreshId=React.useRef(0);
async function refresh(){
 const request=++refreshId.current;
 try{
  let[a,b,c,d]=await Promise.all([api('/api/images?fruit='+fruit),api('/api/training'),api('/api/models'),api('/api/stats?fruit='+fruit)]);
  if(request!==refreshId.current)return;
  I(a);J(b.filter(job=>job.fruit===fruit));M(c);S(d);
  Q(previous=>previous.startsWith('API: ')?'':previous);
 }catch(e){Q('API: '+e.message)}
}
useEffect(()=>{refresh();let t=setInterval(refresh,4000);return()=>clearInterval(t)},[fruit]);
async function upload(e){
 const input=e.currentTarget
 const files=Array.from(input.files)
 if(!files.length)return
 const errors=[]
 let saved=0
 input.disabled=true
 try{
  for(const f of files){
   try{
    if(!/\.tiff?$/i.test(f.name))throw Error('Choose a .tif or .tiff file.')
    if(f.size>20*1024*1024)throw Error('Image limit is 20 MB.')
    const fd=new FormData()
    fd.append('file',f)
    await api('/api/images?fruit='+fruit,{method:'POST',body:fd})
    saved++
   }catch(err){
    const message=err.message==='Use JPG, PNG or WEBP.'?'Reload the updated PACK OS service to enable TIFF uploads.':err.message
    errors.push(f.name+' — '+message)
   }
  }
  if(saved)setShowReviewed(false)
  Q(saved+' of '+files.length+' TIFF files uploaded.'+(errors.length?' '+errors[0]:''))
 }finally{
  input.value=''
  input.disabled=false
  if(saved)refresh()
 }
}
const [action,setAction]=useState(''), [confirmed,setConfirmed]=useState(null), [failure,setFailure]=useState('');
const busy=!!action;
async function createMask(points,tolerance,class_id){
 setAction('mask');
 try{
  const {outline}=await api('/api/images/'+sel.id+'/defect-mask',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({points,tolerance})
  });
  const xs=outline.map(p=>p[0]),ys=outline.map(p=>p[1]);
  const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
  edit(old=>[...old,{kind:'mask',class_id,outline,x_center:(l+r)/2,y_center:(t+b)/2,width:r-l,height:b-t}]);
 }finally{setAction('')}
}
const included=new Set(gradingEvidence(anns,sel));
const current=!!sel && confirmed?.boxes===anns;
const reviewed=current && confirmed.reviewed;
const saved=current && (confirmed.saved || reviewed);
async function open(x,fromQueue=null,label=null){
 if(busy)return;
 if(sel&&!current&&!window.confirm('Discard unsaved edits and open another image?'))return;
 setAction('loading');
 try{
  const boxes=await api(`/api/images/${x.id}/annotations`);
  if(label!==null)C(label);
  setQueue(fromQueue);Sel(x);A(boxes);setConfirmed({boxes,reviewed:x.reviewed});setFailure('');
  P('Annotation Studio');
 }catch(e){Q('Could not load annotations. '+e.message)}
 finally{setAction('')}
}
function confirmStatus(isReviewed){
 setConfirmed({boxes:anns,saved:true,reviewed:isReviewed});
 I(items=>items.map(x=>x.id===sel.id?{...x,reviewed:isReviewed}:x));
}
async function save(review){
 if(!sel || busy || reviewed || (!review && saved))return;
 const path=`/api/images/${sel.id}`;
 let stored=saved;
 setFailure('');
 try{
  if(!stored){
   setAction(review?'savingForReview':'saving');
   const result=await api(path+'/annotations',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({annotations:anns}),signal:AbortSignal.timeout(15000)});
   if(result.saved!==anns.length)throw Error('Save count mismatch');
   stored=true;
   confirmStatus(false);
  }
  if(review){
   setAction('reviewing');
   const result=await api(path+'/review',{method:'POST',signal:AbortSignal.timeout(15000)});
   if(!result.reviewed)throw Error('Review not confirmed');
   confirmStatus(true);
  }
 }catch{
  setFailure(stored?'Annotations saved. Review unconfirmed. Try Mark reviewed again.':'Save unconfirmed. Your edits are still here. Try again.');
 }finally{
  setAction('');
  refresh();
 }
}
async function train(){try{await api('/api/training',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fruit,model_size:size,scratch,epochs,val_fraction:.2,frames,dot_px:Number(dotPx)})});Q('Training job queued');P('AI Training');refresh()}catch(e){Q(e.message)}}
let nav=[['Overview',Activity],['Dataset Manager',Database],['Annotation Studio',Layers3],['Knowledge Centre',BookOpen],['Website Learning',Globe],['AI Training',FlaskConical],['Model Registry',Boxes],['Grading Engine',ShieldCheck],['AI Sensitivity',SlidersHorizontal],['Live Inspection',Eye]];
return <div className="app" data-theme={theme}><aside><div className="brand"><div className="logo"><Apple/></div><div><b>PACK <i>OS</i></b><small>AI FRUIT INTELLIGENCE</small></div></div><div className="local">● PACKHOUSE OPERATIONS</div><div className="pack-links"><a href="index.html">Dashboard</a><a href="qc.html">Quality Control</a></div><small className="navcap">WORKSPACE</small>{nav.map(([n,Icon])=><button className={page===n?'active':''} onClick={()=>{setGradingTab(null);P(n)}}><Icon size={17}/>{n}</button>)}</aside><main><header><span>PACK OS　/　<b>{page}</b></span><div>● OPERATOR REVIEW <button className="theme" onClick={()=>{const next=theme==='dark'?'light':'dark';T(next);localStorage.setItem('packhouseTheme',next)}}>{theme==='dark'?<Sun/>:<Moon/>}</button></div></header><section className="content"><div className="heading"><div><small>✦ PACK OS INTELLIGENCE SUITE</small><h1>{page}</h1><p>{page==='Website Learning'?'Teach the guide from public pages and send fruit photos for review.':page==='Knowledge Centre'?'Use Hortgro references to review local camera images.':page==='AI Sensitivity'?'Set the minimum confidence required to count each defect.':page==='Grading Engine'?'Configure Q1–Q5 limits and test one fruit at a time.':'Train, validate and manage your own fruit quality models.'}</p></div><select disabled={busy} value={fruit} onChange={e=>{if(sel&&!current&&!window.confirm("Discard unsaved edits and switch projects?"))return;F(e.target.value);setShowReviewed(false);Sel(null);I([]);A([]);configure({modelId:null})}}><option value="plum">Plum project</option><option value="citrus">Citrus project</option></select></div>{(page==='Overview'||page==='Live Inspection'||page==='Model Registry')&&activeModel&&<div className="model-warning">
 <strong>Review required - v{activeModel.version}</strong>
 {activeModel.metrics.recall!=null&&<span>Validation recall {(100*activeModel.metrics.recall).toFixed(1)}%{activeModel.metrics.validation_images?' across '+activeModel.metrics.validation_images+' images':''}.</span>}
 <span>Check fruit manually. Predictions may miss defects and do not control sorting.</span>
</div>}{msg&&<div className="notice" onClick={()=>Q('')}>{msg}　×</div>}
{page==='Overview'&&<><div className="hero"><small>● FRUIT INTELLIGENCE</small><h2>Review fruit photos and<br/><em>train defect detectors.</em></h2><p>Label fruit defects, compare model results and check individual images against your grading rules.</p><button className="primary" onClick={()=>P('Dataset Manager')}><ImagePlus size={16}/> Open image library</button></div><div className="stats">{[['Images collected',stats.images],['Images reviewed',stats.reviewed],['Annotations',stats.annotations],['Registered models',stats.models]].map(([a,b])=><div className="card"><small>{a}</small><b>{b||0}</b><span>In {fruit} workspace</span></div>)}</div><div className="panel"><h3>Training pipeline</h3><div className="steps">{['Collect images','Annotate defects','Review dataset','Train YOLO','Validate model','Register model'].map((s,i)=><div><b>0{i+1}</b><span>{s}</span></div>)}</div></div><div className="panel"><h3>Recent training jobs</h3>{jobs.slice(0,5).map(j=><p>Job #{j.id} · {j.status} — {j.message}</p>)}</div></>}
{page==='Knowledge Centre'&&<Knowledge key={fruit} fruit={fruit} library={imgs} api={api} classes={classes} preview={imageUrl}
 topic={topic} pick={pick} navigate={P} open={open} grade={tab=>{setGradingTab(tab);P('Grading Engine')}}/>}
{page==='Website Learning'&&<WebsiteLearning fruit={fruit} refresh={refresh} openDataset={()=>{setShowReviewed(false);P('Dataset Manager')}}/>}
{page==='Dataset Manager'&&<div className="panel">
 <div className="row"><div><h3>Image library</h3>
  <p>{imgs.length} images · {new Set(imgs.map(x=>x.capture||x.id)).size} capture IDs</p>
 </div><label className="primary upload"><Upload size={16}/> Upload TIFF<input type="file" aria-label="Upload TIFF images" accept=".tif,.tiff,image/tiff" multiple onChange={upload}/></label></div>
 <p>Select one or more single-page .tif or .tiff files, up to 20 MB and 40 megapixels each. Training uses the original TIFF.</p>
 <div className="grade-tabs" role="group" aria-label="Review status">
  <button aria-pressed={!showReviewed} onClick={()=>setShowReviewed(false)}>Needs review ({imgs.length-reviewedCount})</button>
  <button aria-pressed={showReviewed} onClick={()=>setShowReviewed(true)}><Check size={15}/>Reviewed ({reviewedCount})</button>
 </div>
 {showReviewed&&<p>Open a photo to check its annotations. Saving edits returns it to Needs review until you mark it reviewed again.</p>}
 <div className="gallery">{gallery.map(x=>
  <button className="thumb" key={x.id} onClick={()=>open(x,showReviewed)}>
   <Photo src={imageUrl(x)} loading="lazy" alt={x.original_name}/>
   <b>{x.original_name}</b><small>{x.width}×{x.height} · {x.reviewed?'Reviewed':'Needs review'}</small>
  </button>
 )}</div>
 {!gallery.length&&<div className="empty">{showReviewed?'Reviewed photos will appear here.':imgs.length?'All photos reviewed. Open Reviewed to see them.':'Upload TIFF images to begin.'}</div>}
</div>}
{page==='Annotation Studio'&&<div className="annotation-layout"><div className="panel annotation-main"><div className="row"><div><h3>Visual annotation studio</h3><p>{sel?sel.original_name:'Choose an image from Dataset Manager to begin.'}</p></div>{sel&&<div className="image-nav">
 <button disabled={busy||!previousPhoto} className="secondary" onClick={()=>open(previousPhoto,queue)}>← Previous</button>
 <button disabled={busy||!nextPhoto} className="secondary" onClick={()=>open(nextPhoto,queue)}>Next →</button>
</div>}</div>{sel?.source&&<p><a href={sel.source} style={{color:'var(--green)'}} target="_blank" rel="noreferrer">Original webpage</a> · <a href={sel.photo} style={{color:'var(--green)'}} target="_blank" rel="noreferrer">Source photo</a></p>}{sel?<Suggestions key={sel.id} api={api} image={sel} models={fruitModels} options={options}
 configure={configure} annotations={anns} setAnnotations={edit} classes={classes} colors={defectColors} busy={busy}>
 {(proposals,hover,layout,mask)=><CameraViews createMask={createMask} busy={busy} layout={layout} mask={mask} src={imageUrl(sel)} Canvas={AnnotationCanvas} tool={tool} changeTool={changeTool} activeClass={cid} image={sel} annotations={anns} setAnnotations={edit}
  classNames={classes} proposals={proposals} hover={hover}/>}
</Suggestions>:<div className="empty">Go to Dataset Manager and select an image to annotate.</div>}</div><div className="panel annotation-tools"><h3>Annotation classes</h3><p>Choose a label, then {tool==='dot'?'click the centre of each defect.':tool==='mask'?'click inside a defect or trace its edge.':'drag around each defect.'}</p>{cid===8&&<p>Mark the stem as a landmark. Use a box or mask for its extent. Boxes and masks use their enclosing rectangle. A dot covers 16 × 16 pixels. Mark bruising or soft spots separately.</p>}{hint&&<details key={cid}><summary style={{cursor:'pointer',color:'var(--green)'}}>Review guide · {hint.name}</summary>
 <p>{hint.cue}</p><Guidance topic={hint}/></details>} {fruit==='plum'&&<ProtocolChecks id={cid} name={classes[cid]}/>}<div className="class-picker">{classes.map((c,i)=><button key={i} className={cid===i?'chosen':''} onClick={()=>C(i)}><i style={{background:defectColors[i]}}/><span>{i}. {c}{i===8?' · Landmark':''}</span></button>)}</div><div className="annotation-list"><h3>Annotations ({anns.length})</h3>{anns.map((a,i)=><div key={i} className="annotation-entry"><i style={{background:defectColors[a.class_id]}}/><span>{i+1}. {classes[a.class_id]}</span><small>{a.class_id===STEM?'Landmark':!included.has(a)?'Ignored at stem':a.kind==='dot'?'Dot':a.kind==='mask'?'Mask':Math.round(a.width*100)+'×'+Math.round(a.height*100)+'%'}</small></div>)}{!anns.length&&<small>No annotations yet.</small>}</div>
<div className="annotation-actions save-actions">
 <button className="primary" disabled={!sel||busy||saved} data-done={saved} onClick={()=>save(false)}>
  {action.startsWith('saving')?<>Saving…</>:saved?<><Check size={15}/>Saved</>:<><Save size={15}/>Save annotations</>}
 </button>
 <button className="secondary" aria-busy={busy} disabled={!sel||busy||reviewed} data-done={reviewed} onClick={()=>save(true)}>
  {action==='reviewing'||action==='savingForReview'?<>Marking reviewed…</>:reviewed?<><Check size={15}/>Reviewed</>:'Mark reviewed'}
 </button>
 <div role="status" className={failure?"save-note failed":"save-note"} data-error={!!failure}>
  {action==='loading'?'Loading annotations…':!sel?'':action.startsWith('saving')?'Saving annotations…':action==='reviewing'?'Annotations saved. Confirming review…':failure||(!current?'Unsaved changes':reviewed?'Annotations saved and image reviewed.':saved?'Annotations saved.':'')}
 </div>
</div>
</div></div>}{page==='AI Training'&&<div className="columns"><div className="panel"><h3>Train a YOLO model</h3><p>Training uses reviewed images. Stem area teaches location only. Only bruising and soft spots count as defects inside it. Captures stay together in either training or validation.</p>
<label>Training input<select value={frames?'views':'images'} onChange={e=>setFrames(e.target.value==='views')}>
<option value="images">Full images</option><option value="views">30 camera views per image</option></select></label>
{frames&&<p>Uses detected dividers and clips each label to the view containing its centre. Check cross-view boxes before training.</p>}
<label>Training square for each dot (pixels)
<input type="number" min="2" max="256" step="1" value={dotPx} onChange={e=>setDotPx(e.target.value)}/></label>
<p>Dots show locations only. Training uses this estimated side length in original pixels, clipped at the image or view edge. Draw boxes for exact sizes.</p>
<label>Starting weights<select value={scratch?'new':'base'} onChange={e=>setScratch(e.target.value==='new')}>
  <option value="new">From scratch (random weights)</option><option value="base">Fine-tune local YOLO weights</option>
</select></label><label>Model size<select value={size} onChange={e=>Z(e.target.value)}><option value="n">YOLOv8 Nano — fastest</option><option value="s">YOLOv8 Small</option><option value="m">YOLOv8 Medium</option></select></label><label>Epochs<input type="number" min="1" max="500" value={epochs} onChange={e=>E(+e.target.value)}/></label><button className="primary" disabled={!Number.isInteger(+dotPx)||dotPx<2||dotPx>256} onClick={train}><Play size={16}/> Start local training</button></div><div className="panel"><h3>Training history</h3>{jobs.map(j=><p>Job #{j.id} · {j.status}<br/><small>{j.message}</small></p>)}</div></div>}
{page==='Model Registry'&&<div className="panel"><h3>Registered models</h3><p>Verify results on independent fruit before promotion. Estimates require operator review.</p>{!fruitModels.length&&<p>No models for {fruit} yet.</p>}{fruitModels.map(m=><div key={m.id} className="model"><b>{fruit} detector · {m.version} · {m.metrics?.frames?'Camera views':'Full images'}{m.metrics?.map50!=null&&<small><br/>{m.metrics.epochs?(m.metrics.scratch?'From scratch':'Fine-tuned')+' / '+m.metrics.epochs+' epochs':'Imported model'} / mAP50 {(m.metrics.map50*100).toFixed(2)}% / Recall {(m.metrics.recall*100).toFixed(2)}%</small>}</b>{m.promoted?<span>ACTIVE</span>:<button className="secondary" onClick={async()=>{if(!confirm('Replace the active '+fruit+' model with v'+m.version+'? Check the validation scores before proceeding.'))return;try{await api(`/api/models/${m.id}/promote`,{method:'POST'});refresh()}catch(error){Q(error.message)}}}>Promote model</button>}</div>)}</div>}
{(page==='Grading Engine'||page==='AI Sensitivity')&&<Grading sensitivity={page==='AI Sensitivity'} initialTab={gradingTab} api={api} library={imgs} models={fruitModels} preview={imageUrl} key={fruit} fruit={fruit} classes={classes} goLive={()=>{setCompare(false);P('Live Inspection')}}/>}
<div hidden={page!=='Live Inspection'}>
 {page==='Live Inspection'&&<div className="grade-tabs">
  <button aria-pressed={!compare} onClick={()=>setCompare(false)}>Single image</button>
  <button aria-pressed={compare} onClick={()=>setCompare(true)}>Batch comparison</button>
 </div>}
 {page==='Live Inspection'&&!compare&&<LiveInspection key={fruit} library={imgs} api={api} fruit={fruit} classes={classes}
 colors={defectColors} initialThreshold={options.threshold}/>}
 {compare&&<BatchInspection key={fruit} fruit={fruit} library={imgs} api={api} classes={classes}
  preview={imageUrl} onOpen={open} models={fruitModels}/>}
</div>
<footer>PACK OS AI FRUIT INTELLIGENCE <span>{window.packhouseFruitWorkstation?'THIS WORKSTATION':'PACK OS'} · {fruit.toUpperCase()} PROJECT</span></footer></section></main></div>}
async function boot(){
  try{
    setArchive(await api('/files/batches/rubySun.json'));
    createRoot(document.getElementById('root')).render(<App/>);
  }catch(error){
    const status=document.querySelector('#root [role=status]');
    status.textContent=error.message;
    const retry=document.createElement('button');
    retry.textContent='Retry';
    retry.onclick=()=>location.reload();
    status.after(retry);
  }
}
boot();
