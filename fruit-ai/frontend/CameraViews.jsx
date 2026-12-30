import {Photo} from './packhouse.jsx';
import {maskedMark} from './fruitMask.mjs';
import React,{useState} from 'react';
import './camera.css';

const cameras=['LEFT','CENTER','RIGHT'];
const number=n=>String(n).padStart(2,'0');

function region(cell,image){
 const [l,t,r,b]=cell.bounds;
 return {x:l/image.width,y:t/image.height,w:(r-l)/image.width,h:(b-t)/image.height};
}

function Border({cells,bounds,weight}){
 if(!cells?.length)return null;
 const [l,t,r,b]=bounds;
 return <svg className="fruit-border" aria-hidden="true" viewBox={[l,t,r-l,b-t].join(' ')}
  preserveAspectRatio="none" style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'}}>
  {cells.flatMap(cell=>(cell.outlines||[]).map((points,i)=>
   <polygon key={cell.camera+cell.position+'-'+i} points={points.map(p=>p.join(',')).join(' ')}
    fill="none" stroke="#58ffbf" strokeWidth={weight} strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
  ))}
 </svg>
}

export function Crop({src,area,alt}){
 if(!area)return <Photo src={src} alt={alt} draggable={false}/>;
 return <div className="crop"><Photo src={src} alt={alt} draggable={false}
  style={{width:100/area.w+'%',height:100/area.h+'%',left:-100*area.x/area.w+'%',top:-100*area.y/area.h+'%'}}/></div>
}

function contains(a,b){
 const x=Math.min(1-1e-9,b.x_center),y=Math.min(1-1e-9,b.y_center);
 return x>=a.x-1e-12 && x<a.x+a.w-1e-12 && y>=a.y-1e-12 && y<a.y+a.h-1e-12;
}

function local(a,b,index){
 const l=Math.max(0,(b.x_center-b.width/2-a.x)/a.w);
 const r=Math.min(1,(b.x_center+b.width/2-a.x)/a.w);
 const t=Math.max(0,(b.y_center-b.height/2-a.y)/a.h);
 const bottom=Math.min(1,(b.y_center+b.height/2-a.y)/a.h);
 const polygon=b.polygon?.map(([x,y])=>[(x-a.x)/a.w,(y-a.y)/a.h]);
 const outline=b.outline?.map(([x,y])=>[(x-a.x)/a.w,(y-a.y)/a.h]);
 return {...b,outline,polygon,index,x_center:(l+r)/2,y_center:(t+bottom)/2,width:r-l,height:bottom-t};
}

function globalBox(a,b){
 // A point exactly on the right or bottom edge stays in the active cell.
 const position=v=>b.kind==='dot'?Math.min(1-1e-9,v):v;
 return {kind:b.kind,class_id:b.class_id,x_center:a.x+position(b.x_center)*a.w,
  y_center:a.y+position(b.y_center)*a.h,width:b.width*a.w,height:b.height*a.h};
}

export default function CameraViews({layout,mask,image,src,Canvas,annotations,setAnnotations,proposals,...props}){
 const [reveal,setReveal]=useState(false);
 const [border,showBorder]=useState(()=>localStorage.getItem('pack.fruitBorder')!=='off');
 const [position,rotate]=useState(1);
 const [viewZoom,setViewZoom]=useState(1);
 const step=React.useCallback(delta=>rotate(i=>(i-1+delta+10)%10+1),[]);
 const [camera,choose]=useState('');
 const cells=layout?.views||[];
 const trio=cells.filter(c=>c.position===position);
 const cell=trio.find(c=>c.camera===camera);
 const area=cell&&region(cell,image);
 const available=cells.some(c=>c.outlines?.length);
 const visible=border&&available;
 const layer=visible?<Border cells={cell?[cell]:cells} bounds={cell?.bounds||[0,0,image.width,image.height]} weight={cell?2:1.25}/>:null;
 const inView=b=>contains(area,b);
 const boxes=area?annotations.map((b,i)=>inView(b)?local(area,b,i):null).filter(Boolean):annotations;
 const savedShapes=mask?.length?boxes.map(b=>{
  if(b.kind==="mask")return b;
  const mark=maskedMark(area?annotations[b.index]:b,image,mask);
  return mark&&area?local(area,mark,b.index):mark;
 }):null;
 const flagged=savedShapes?savedShapes.filter(s=>!s).length:0;
 const suggestions=area?proposals.filter(inView).map(b=>local(area,b)):proposals;
 // Keep original coordinates for untouched boxes, including those spanning a divider.
 function edit(update){
  const next=update(boxes);
  const byIndex=new Map(next.map(b=>[b.index,b]));
  const prior=new Map(boxes.map(b=>[b.index,b]));
  const result=annotations.flatMap((b,i)=>{
   if(!prior.has(i))return [b];
   const edited=byIndex.get(i);
   if(!edited)return [];
   if(b.kind==="mask")return [{...b,class_id:edited.class_id}];
   return [edited===prior.get(i)?b:globalBox(area,edited)];
  });
  setAnnotations([...result,...next.filter(b=>b.index===undefined).map(b=>globalBox(area,b))]);
 }
 const summary=[...new Set(annotations.map(b=>props.classNames[b.class_id]))];
 return <>
  {layout?.error&&<p>Camera layout unavailable. Full image editing is available.</p>}
  {!!cells.length&&<div className="camera-picker">
   <div className="camera-head">
    <strong>{image.channel||'Capture'} · Rotation {number(position)} / 10</strong>
    <label style={{display:'flex',alignItems:'center',gap:6,margin:'0 0 0 auto',cursor:'pointer'}}>
     <input type="checkbox" style={{margin:0,width:'auto',accentColor:'var(--green)'}} checked={visible}
      disabled={!available} onChange={e=>{showBorder(e.target.checked);localStorage.setItem('pack.fruitBorder',e.target.checked?'on':'off')}}/>
     Fruit border
    </label>
    <button aria-pressed={!cell} onClick={()=>choose('')}>Full image</button>
   </div>
   <div className="positions">{Array.from({length:10},(_,i)=>
    <button key={i} aria-label={'Rotation '+(i+1)} aria-pressed={position===i+1} onClick={()=>rotate(i+1)}>{number(i+1)}</button>)}</div>
   <div className="synchronized">{cameras.map((name,i)=>{
    const frame=region(trio[i],image);
    return <button key={name} aria-pressed={camera===name} onClick={()=>choose(name)}>
     <span className="camera-preview" style={{aspectRatio:frame.w*image.width/(frame.h*image.height)}}><Crop area={frame} src={src} alt=""/>
      {visible&&<Border cells={[trio[i]]} bounds={trio[i].bounds} weight={1.2}/>}</span>
     <b>{name}</b><small>{annotations.filter(b=>contains(frame,b)).length} marks</small>
    </button>
   })}</div>
   <p>{!available?'No matching fruit outline. ':visible&&cell?(cell.width_px?'Fruit width '+cell.width_px+' px · ':cell.outlines?.length?'Width unavailable · ':'No outline in this view · '):''}{layout.method==='estimated'?'Estimated dividers. Check alignment before editing. ':''}{cell?camera+' '+number(position)+' · Edit this view below.':'Choose a camera to enlarge a view.'} Save and review apply to the full image.</p>
  </div>}
  {!!flagged&&<div className="mask-warning" role="status">
   <span>{flagged} existing marks outside the mask or too large for one fruit. Check before review.</span>
   <button className="secondary" onClick={()=>setReveal(!reveal)}>{reveal?'Hide flagged marks':'Show flagged marks'}</button>
  </div>}
  <Canvas navigation={cell?{step,zoom:viewZoom,setZoom:setViewZoom,label:camera+' '+number(position)+' / 10'}:null}
   savedShapes={reveal?null:savedShapes} {...props} borderLayer={layer} key={cell?camera+position:'all'} image={image} area={area} annotations={boxes}
   setAnnotations={area?edit:setAnnotations} proposals={suggestions}/>
  {!!cells.length&&<div className="fruit-summary"><b>Across 30 views</b> {summary.join(' · ')||'No labels yet'}
   <small>Each class appears once. Repeated views may show the same defect. AI decisions below apply to the full image.</small>
  </div>}
 </>
}
