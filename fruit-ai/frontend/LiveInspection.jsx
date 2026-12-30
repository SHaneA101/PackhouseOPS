import {ProtocolChecks} from './Protocol.jsx';
import {visibleEvidence,gradingEvidence} from './stem.mjs';
import {findCapture,makeMask,maskedChannel,maskedDetection,maskStyle} from './fruitMask.mjs';
import {InspectionGrade} from './Grading.jsx';
import React,{useEffect,useRef,useState} from 'react';
import {Camera,ImagePlus} from 'lucide-react';
import {Threshold} from './Suggestions.jsx';
import './inspection.css';

// Match the API's original pixel coordinates, including the first page of TIFFs.
async function decodeFile(file){
 if(/\.tiff?$/i.test(file.name)||file.type==='image/tiff'){
  const {default:UTIF}=await import('utif');
  const data=await file.arrayBuffer();
  const page=UTIF.decode(data)[0];
  UTIF.decodeImage(data,page);
  const rgba=new Uint8ClampedArray(UTIF.toRGBA8(page));
  return createImageBitmap(new ImageData(rgba,page.width,page.height));
 }
 return createImageBitmap(file,{imageOrientation:'none'});
}

function Picture({bitmap,crop,description}){
 const ref=useRef(null);
 const [x,y,w,h]=crop||[0,0,bitmap.width,bitmap.height];
 useEffect(()=>{
  const canvas=ref.current;
  canvas.width=w;
  canvas.height=h;
  canvas.getContext('2d').drawImage(bitmap,x,y,w,h,0,0,w,h);
 },[bitmap,x,y,w,h]);
 return <canvas role="img" aria-label={description} ref={ref} style={{aspectRatio:w/h}}/>;
}

function frame([x1,y1,x2,y2],[x,y,w,h],color){
 return {left:100*(x1-x)/w+'%',top:100*(y1-y)/h+'%',
  width:100*(x2-x1)/w+'%',height:100*(y2-y1)/h+'%', '--mark':color};
}

function DetectionEdge({d,area,color}){
 const [x,y,w,h]=area;
 return <svg className="inspection-edge" viewBox={[x,y,w,h].join(' ')} preserveAspectRatio="none" aria-hidden="true">
  <polygon points={d.edge.map(p=>p.join(',')).join(' ')} stroke={color} fill={color}
   fillOpacity=".1" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
 </svg>
}

function closeUp([x1,y1,x2,y2],image){
 const pad=Math.max(8,.24*Math.max(x2-x1,y2-y1));
 const x=Math.max(0,Math.floor(x1-pad)),y=Math.max(0,Math.floor(y1-pad));
 return [x,y,Math.min(image.width,Math.ceil(x2+pad))-x,Math.min(image.height,Math.ceil(y2+pad))-y];
}

function grayscale(image){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=32;
 const ctx=canvas.getContext('2d');
 ctx.drawImage(image,0,0,32,32);
 const pixels=ctx.getImageData(0,0,32,32).data;
 for(let i=0;i<pixels.length;i+=4){
  if(Math.abs(pixels[i]-pixels[i+1])>3||Math.abs(pixels[i]-pixels[i+2])>3)return false;
 }
 return true;
}

const percent=d=>(d.confidence*100).toFixed(1)+'%';

export default function LiveInspection({fruit,library,api,classes,colors,initialThreshold}){
 const [file,setFile]=useState(null),[image,setImage]=useState(null);
 const [threshold,filter]=useState(initialThreshold),[result,setResult]=useState(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [selected,select]=useState(0),[outline,showOutline]=useState(true);
 const [zoom,setZoom]=useState(1);
 const request=useRef(null);
 const pane=useRef(null);
 React.useLayoutEffect(()=>{
  const el=pane.current;
  if(el){
   el.scrollLeft=(el.scrollWidth-el.clientWidth)/2;
   el.scrollTop=(el.scrollHeight-el.clientHeight)/2;
  }
 },[zoom,selected,result]);
 useEffect(()=>{
  if(!file)return;
  let disposed=false,bitmap;
  decodeFile(file).then(value=>{
   if(disposed){value.close();return}
   bitmap=value;
   setImage(value);
  }).catch(()=>{if(!disposed)setError('Cannot preview this file. Try a TIFF, JPEG, PNG or WebP image.')});
  return ()=>{disposed=true;bitmap?.close();request.current?.abort()};
 },[file]);

 async function inspect(){
  const fd=new FormData();
  fd.append('file',file);
  const ctl=new AbortController();
  request.current=ctl;
  setBusy(true);setError('');setResult(null);select(0);
  try{
   // Retain the slider's full range so filtering needs no repeat inference.
   const row=findCapture(library,file.name,image);
   const data=await api('/api/predict?fruit='+fruit+'&confidence=0.05'+(row?'&image_id='+row.id:''),{
    method:'POST',body:fd,signal:ctl.signal});
   data.detections.push(...(data.stem_context||[]));
   const restrict=maskedChannel(row)||/\.(soft2?|ir|binarymask)(_\d+)?\./i.test(file.name)||grayscale(image);
   if(restrict){
    const layout=row?await api('/api/images/'+row.id+'/views',{signal:ctl.signal}):null;
    const mask=makeMask(layout);
    const clean=data.detections.map(d=>maskedDetection(d,mask)).filter(Boolean);
    data.maskMessage=mask.length?'Fruit mask active · '+(data.detections.length-clean.length)+' background or oversized predictions excluded.':
     'No matching fruit mask. Use an image from the library with its original filename. Predictions hidden.';
    data.detections=clean;
   }
   if(!ctl.signal.aborted)setResult(data);
  }catch(e){if(!ctl.signal.aborted)setError(e.message)}
  finally{if(!ctl.signal.aborted)setBusy(false)}
 }

 const detections=visibleEvidence(result?.detections||[],threshold/100)
  .sort((a,b)=>b.confidence-a.confidence);
 const classCount=new Set(detections.map(d=>d.class_id)).size;
 const active=detections[selected];
 const name=d=>classes[d.class_id]||d.class_name;
 const color=d=>colors[d.class_id]||'#ffe869';
 const full=image&&[0,0,image.width,image.height];
 const crop=active&&closeUp(active.xyxy,image);
 return <section className="inspection">
  <div className="panel">
   <div className="inspection-controls">
    <label className="inspection-file"><ImagePlus size={18}/><span>{file?.name||'Choose fruit image'}</span>
     <input aria-label="Choose fruit image" type="file" accept="image/*,.tif,.tiff" disabled={busy} onChange={e=>{
      const next=e.target.files[0];if(!next)return;
      setImage(null);setFile(next);setResult(null);select(0);setError('');
     }}/>
    </label>
    <Threshold value={threshold} onChange={value=>{filter(value);select(0)}}/>
    <button className="primary" disabled={!image||busy} onClick={inspect}>
     <Camera size={16}/>
     {busy?'Inspecting…':'Run inspection'}
    </button>
   </div>
   <div className="inspection-status" role="status">
    {error||(!file?'Choose a TIFF, JPEG, PNG or WebP image to preview it here.':
     !image?'Loading image…':busy?'Checking the image locally…':!result?'Ready to inspect · '+image.width+' × '+image.height:
     'Model v'+result.model_version+' · '+(active?
      detections.length+' visible · '+classCount+(classCount===1?' class':' classes')+' · Review required':
      gradingEvidence(result.detections).length?'No detections at '+threshold+'%. Lower the threshold to see weaker predictions.':'No qualifying detections. Check the image manually.'))}
   </div>
   {result?.maskMessage&&<p className="mask-status">{result.maskMessage}</p>}
   {image&&<div className="inspection-image" style={{aspectRatio:image.width/image.height,maxWidth:500*image.width/image.height}}>
    <Picture bitmap={image} description="Full inspection image"/>
    {detections.map((d,i)=><React.Fragment key={i}>
     {d.edge&&<DetectionEdge d={d} area={full} color={color(d)}/>}
     <button type="button" className={'inspection-box'+(d.edge?' edge-hit':'')}
     style={{...frame(d.xyxy,full,color(d)),...maskStyle(d)}} aria-pressed={selected===i}
     aria-label={'Show detection '+(i+1)+' '+name(d)} title={name(d)+' · '+percent(d)} onClick={()=>select(i)}>
     <span>{i+1}</span>
    </button></React.Fragment>)}
   </div>}
  </div>
  {result&&<InspectionGrade fileName={file.name} library={library} fruit={fruit} classes={classes} result={result} displayThreshold={threshold}/>}
  {active&&<div className="inspection-results">
   <div className="panel">
    <h3>Detection close-up</h3>
    <div className="inspection-caption">
     <b>#{selected+1} · {name(active)} · {percent(active)}</b>
     <button className="secondary" onClick={()=>showOutline(!outline)}>{outline?'Hide outline':'Show outline'}</button>
    </div>
    <div className="inspection-zoom" role="group" aria-label="Close-up magnification">
     {[1,2,4].map(z=><button key={z} className="secondary" aria-pressed={zoom===z} onClick={()=>setZoom(z)}>{z}×</button>)}
    </div>
    <div className="inspection-pan" ref={pane} key={selected+'-'+zoom}>
    <div className="inspection-image" style={{aspectRatio:crop[2]/crop[3],width:zoom*100+'%',maxWidth:370*zoom*crop[2]/crop[3]}}>
     <Picture bitmap={image} crop={crop} description={name(active)+' close-up'}/>
     {outline&&active.edge&&<DetectionEdge d={active} area={crop} color={color(active)}/>}
     {outline&&!active.edge&&<div className="inspection-box" style={{...frame(active.xyxy,crop,color(active)),...maskStyle(active)}}/>}
    </div>
    </div>
    <p>{active.camera&&active.camera+' · Rotation '+active.position+' · '}{active.edge?'Estimated defect edge':'Detection box · No distinct edge'} · Verify visually before grading.</p>
   </div>
   <div className="panel"><h3>Detections</h3>
    <div className="inspection-list">
     {detections.map((d,i)=><button key={i} aria-pressed={i===selected} onClick={()=>select(i)}>
      <b style={{background:color(d)}}>{i+1}</b>
      <span>{name(d)}{d.camera&&<small>{d.camera} · Rotation {d.position}</small>}</span>
      <strong>{percent(d)}</strong>
     </button>)}
    </div>
    {fruit==='plum'&&<ProtocolChecks id={active.class_id} name={name(active)}/>}
    <p>Choose a number on the image or a detection above. Multiple views can show the same defect.</p>
   </div>
  </div>}
 </section>
}
