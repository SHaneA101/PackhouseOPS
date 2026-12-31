import React,{useState} from 'react';
import {Download,Upload,Check,SlidersHorizontal} from 'lucide-react';
import {grades,assess,assessAI,exampleAI,machineProfile,storageKey,validate,loadProfile,fromGlobalScan} from './grading.mjs';
import {STEM} from './stem.mjs';
import Qualifier from './Qualifier.jsx';
let archive;
export function setArchive(data){archive=data}
import './grading.css';

const title=s=>s.replace(/([a-z])([A-Z])/g,'$1 $2');
const grade=q=>q?'Q'+q:'Review';
const fmt=n=>Number(n.toFixed(2)).toLocaleString('en-ZA',{maximumFractionDigits:2});

function download(filename,content,type){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([content],{type}));
 a.download=filename;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

function Result({result,caption,unit}){
 const [first]=result.hits;
 return <div className="grade-result" role="status">
  <div className="grade-stamp" data-q={result.grade}>{grade(result.grade)}</div>
  <div><small>{caption}</small><strong>{title(result.reason)}</strong>
   {first?.limit!=null&&<span>{fmt(first.value)} {unit} ≥ {fmt(first.limit)} {unit}</span>}
  </div>
 </div>
}

function ReferenceGrade({fileName,library}){
 const stored=library.find(x=>x.filename===fileName||x.filename.replace(/\.tiff?$/i,'.jpg')===fileName);
 const id=stored?.capture||fileName.split('.')[0];
 const record=archive.records.find(r=>r.id===id);
 if(!record)return null;
 let profile;
 try{profile=loadProfile(machineProfile(archive))}
 catch{return <p>Cannot read GlobalScan rules. Check Grading Engine.</p>}
 return <div>
  <Result result={assess(profile,record)} caption={'GlobalScan replay · recorded '+grade(record.recorded)} unit="area units"/>
  <p>Historical measurements matched by filename · {id}</p>
 </div>
}

export function InspectionGrade({fruit,classes,result,displayThreshold,fileName,library}){
 let p;
 try{p=loadProfile(exampleAI(fruit,classes))}
 catch{return <p role="alert">Cannot read the grading profile. Check Grading Engine.</p>}
 const outcome=assessAI(p,result.detections);
 return <div className="panel grade-live">
  <Result result={outcome} caption={'AI estimate · '+p.name} unit="px²"/>
  {fruit==='plum'&&<ReferenceGrade fileName={fileName} library={library}/>}
  <div><b>Human review required</b>
   <p>{result.maskMessage?'Largest masked area':'Largest box'} per defect class · {p.confidence}% default grading minimum.
    {p.rules.filter(r=>r.index!==STEM&&r.confidence!==undefined).map(r=><span key={r.index}> {title(r.name)} {r.confidence}%.</span>)}
    {displayThreshold!==p.confidence||p.rules.some(r=>r.confidence!==undefined)?' The preview slider changes visibility only.':''} Check for defects the model may miss.</p>
   {outcome.hits.length>0&&<details><summary>Grade breakdown</summary>
    {outcome.hits.map(h=><p key={h.name}>{h.name} · {fmt(h.value)} px² · {grade(h.grade)}</p>)}</details>}
  </div>
 </div>
}

function Replay({profile,choose}){
 const [differences,filter]=useState(false);
 const rows=archive.records.map(r=>({...r,...assess(profile,r)}));
 const mismatches=rows.filter(r=>r.recorded!==r.grade);
 const count=rows.length-mismatches.length;
 function exportResults(){
  const lines=rows.map(r=>[r.id,grade(r.recorded),grade(r.grade),r.reason,...r.values].join(','));
  download('ruby-sun-replay.csv',['capture,recorded,calculated,reason,'+profile.rules.map(r=>r.name).join(','),...lines].join('\r\n'),'text/csv');
 }
 return <section className="panel grade-replay">
  <div className="grade-line"><h3>GlobalScan replay</h3><button className="secondary" onClick={exportResults}><Download size={14}/>Export CSV</button></div>
  <div className="grade-match"><b>{count} / {rows.length}</b> agree with recorded grades</div>
  <p>Ruby Sun · One record per distinct export. This checks rules against machine measurements only.</p>
  <div className="grade-bars">{grades.map(q=>{
   const n=rows.filter(r=>r.grade===q).length;
   return <div key={q} data-q={q}><b>Q{q}</b><span><i style={{width:100*n/rows.length+'%'}}/></span><b>{n}</b></div>
  })}</div>
  <div className="grade-line"><strong>Inspect a capture</strong><button className="secondary" aria-pressed={differences} onClick={()=>filter(!differences)}>Differences ({mismatches.length})</button></div>
  <div className="grade-records">
   {differences&&!mismatches.length&&<p>No differences in these records.</p>}
   {(differences?mismatches:rows).map(r=><button key={r.id} onClick={()=>choose(r)}>
    <span>{r.id}</span><b>{grade(r.recorded)} → {grade(r.grade)}</b>
   </button>)}
  </div>
 </section>
}

function Sensitivity({profile,change,save,invalid,dirty,message}){
 function setMinimum(index,value){
  change({rules:profile.rules.map(rule=>{
   if(rule.index!==index)return rule;
   const next={...rule};
   if(value===profile.confidence)delete next.confidence;
   else next.confidence=value;
   return next;
  })});
 }
 return <section className="panel sensitivity">
  <div className="grade-line"><h3>AI Sensitivity</h3><span className="grade-tag">Default {profile.confidence}%</span></div>
  <p>+ requires more confidence. &minus; accepts lower confidence. Each press changes the minimum by 5 percentage points. Model scores stay unchanged.</p>
  {profile.rules.filter(r=>r.index!==STEM).map(r=>{
   const name=title(r.name),value=r.confidence??profile.confidence;
   return <div className="sensitivity-row" key={r.index}>
    <div className="grade-line"><b>{name}</b>
     {r.confidence!==undefined&&<button className="reset-min" aria-label={'Use default for '+name} onClick={()=>setMinimum(r.index,profile.confidence)}>Use default</button>}
    </div>
    <div className="confidence-meter">
     <button aria-label={'Decrease '+name+' minimum confidence'} disabled={value<=5} onClick={()=>setMinimum(r.index,Math.max(5,value-5))}>&minus;</button>
     <input aria-label={name+' minimum confidence'} aria-valuetext={value+'%'} type="range" min="5" max="95" value={value} onChange={e=>setMinimum(r.index,+e.target.value)}/>
     <button aria-label={'Increase '+name+' minimum confidence'} disabled={value>=95} onClick={()=>setMinimum(r.index,Math.min(95,value+5))}>+</button>
     <strong>{value}%</strong>
    </div>
   </div>
  })}
  <div className="grade-tools"><button className="primary" disabled={!!invalid||!dirty} onClick={save}>Save rules</button>
   <span role="status">{invalid||message||(dirty?'Unsaved changes':'')}</span></div>
 </section>
}

function Editor({base,goLive,sensitivity}){
 const machine=base.source==='machine';
 const initial=()=>{
  try{return {profile:loadProfile(base),error:''}}
  catch{return {profile:base,error:'Saved profile unavailable. Check and save a replacement.'}}
 };
 const [loaded]=useState(initial);
 const [saved,commit]=useState(loaded.profile);
 const [profile,setProfile]=useState(loaded.profile);
 const [message,notify]=useState(loaded.error);
 const blank=()=>({values:base.rules.map(()=>0),double:false});
 const [sample,setSample]=useState(()=>machine?(archive.records.find(r=>r.recorded===3)||archive.records[0]):blank());
 const [version,resetInputs]=useState(0);
 const dirty=JSON.stringify(profile)!==JSON.stringify(saved);
 const unit=machine?'area units':'px²';
 let invalid='';
 try{validate(profile,base)}catch(e){invalid=e.message}
 function change(patch){setProfile({...profile,...patch});notify('')}
 function choose(r){setSample(r);resetInputs(v=>v+1)}
 function changeLimit(i,j,value){
  const rules=profile.rules.map((r,k)=>i!==k?r:
   {...r,limits:r.limits.map((v,col)=>col!==j?v:value===''?null:Number(value))});
  change({rules});
 }
 function save(){
  try{
   validate(profile,base);
   localStorage.setItem(storageKey(profile),JSON.stringify(profile));
   commit(profile);notify('Saved for this project in this browser.');
  }catch(e){notify(e.message)}
 }
 async function readFile(e,isRule){
  const f=e.target.files[0];if(!f)return;
  e.target.value='';
  try{
   const data=JSON.parse(await f.text());
   if(isRule){
    setProfile(validate(data,base));notify('Profile loaded for testing. Save to apply it.');
   }else{
    const record=fromGlobalScan(data,base.rules,f.name);
    choose(record);notify('Loaded '+f.name);
   }
  }catch(e){notify('Import failed. '+e.message)}
 }
 const outcome=invalid?null:assess(profile,sample);
 return <div className={'grade-layout'+(sensitivity?' sensitivity-first':'')}>
  <div>
   <section className="panel grade-controls">
    <div className="grade-line"><h3>{machine?'Ruby Sun · GlobalScan':'AI inspection rules'}</h3>
     <span className="grade-tag">{dirty?'Unsaved changes':machine?'Reference replay':'Advisory'}</span></div>
    <p>{machine?'Use measurements from this four-grade program. The original export has no Q5 limit.':
      'Example rules use the largest detected box per class, in original image pixels. Verify limits with your packhouse before operational use.'}</p>
    <div className="grade-fields">
     <label>Profile name<input value={profile.name} maxLength={64} onChange={e=>change({name:e.target.value})}/></label>
     {machine?<label>Double fruit<select value={profile.double??''} onChange={e=>change({double:+e.target.value||null})}>
      <option value="">Review</option>{grades.map(q=><option value={q} key={q}>Q{q}</option>)}</select></label>:
      <label>Default confidence (%)<input type="number" min="5" max="95" value={profile.confidence} onChange={e=>change({confidence:e.target.value===''?'':+e.target.value})}/></label>}
    </div>
    <p>Q1 is the starting grade. Enter the minimum {unit} for each downgrade. Blank skips a limit. The highest Q number wins. All values are inclusive.</p>
    <div className="grade-table"><table><thead><tr><th>Defect</th>
     {grades.slice(1).map(q=><th key={q} data-q={q}>Q{q}</th>)}
    </tr></thead><tbody>{profile.rules.map((r,i)=>!machine&&r.index===STEM?null:<tr key={r.index}>
     <th>{title(r.name)}</th>{r.limits.map((value,j)=><td key={j}>
      <input type="number" min="0" step="any" aria-label={title(r.name)+' Q'+(j+2)}
       placeholder="—" value={value??''} onChange={e=>changeLimit(i,j,e.target.value)}/>
     </td>)}</tr>)}</tbody></table></div>
    <div className="grade-tools">
     <button className="primary" disabled={!!invalid} onClick={save}><Check size={15}/>Save rules</button>
     <button className="secondary" onClick={()=>{setProfile(base);notify('Defaults loaded. Save to apply.')}}>Load defaults</button>
     {dirty&&<button className="secondary" onClick={()=>{setProfile(saved);notify('')}}>Revert</button>}
     <button className="secondary" disabled={!!invalid} onClick={()=>download(profile.fruit+'-'+profile.source+'-rules.json',JSON.stringify(profile,null,2),'application/json')}>Export rules</button>
     <label className="secondary grade-file"><Upload size={13}/>Import rules<input type="file" aria-label="Import rules" accept=".json" onChange={e=>readFile(e,true)}/></label>
    </div>
    <div className="grade-message" role="status">{invalid||message}</div>
    {machine?<p>Q4 for double fruit is inferred from two records. GlobalScan thresholds apply to machine area measurements only. Test changes against the replay before saving.</p>:
     <p>Stem area is a landmark. Only bruising and soft spots centred inside it count as defects. Healthy predictions do not downgrade fruit. Without a qualifying prediction the result is Review. Repeated views are never summed. AI box area can include background or several views.</p>}
   </section>
  </div>
  <div>
   {!machine&&<Sensitivity {...{profile,change,save,invalid,dirty,message}}/>}
   <section className="panel grade-simulator">
    <div className="grade-line"><h3>Test a grade</h3><button className="secondary" onClick={()=>choose(blank())}>Clear</button></div>
    {outcome?<Result result={outcome} caption={sample.id?'Calculated · recorded '+grade(sample.recorded):'Simulation · '+unit} unit={unit}/>:<p role="alert">{invalid}</p>}
    {sample.id&&<p className="grade-id">{sample.id}</p>}
    {machine&&<label className="secondary grade-file"><Upload size={14}/>Open Ruby Sun result<input type="file" aria-label="Open Ruby Sun result" accept=".json" onChange={e=>readFile(e,false)}/></label>}
    <p>Edit the measurements below to test a single fruit. A zero means the defect is absent.</p>
    <div className="grade-samples" key={version}>
     {profile.rules.map((r,i)=>!machine&&r.index===STEM?null:<label key={r.index}>{title(r.name)}
      <input type="number" min="0" step="any" aria-label={'Test '+title(r.name)} value={sample.values[i]??''} onChange={e=>{
       const values=sample.values.slice();values[i]=e.target.value===''?null:Number(e.target.value);
       setSample({...sample,id:null,values});
      }}/></label>)}
    </div>
    {machine?<button className="secondary" aria-pressed={sample.double} onClick={()=>setSample({...sample,id:null,double:!sample.double})}>Double fruit · {sample.double?'Yes':'No'}</button>:
      <button className="secondary" disabled={dirty||!!invalid} onClick={goLive}>Open Live Inspection →</button>}
    {outcome?.hits.map(h=><div className="grade-hit" key={h.name}><span>{title(h.name)} {h.value!=null&&fmt(h.value)}</span><b data-q={h.grade}>Q{h.grade}</b></div>)}
   </section>
   {machine&&!invalid&&<Replay profile={profile} choose={choose}/>}
  </div>
 </div>
}

export default function Grading({fruit,classes,goLive,initialTab,sensitivity,...props}){
 const [source,setSource]=useState(initialTab||(fruit==='plum'?'machine':'ai'));

 return <section className="grading">
  {!sensitivity&&<div className="grade-tabs">
   {fruit==='plum'&&<button aria-pressed={source==='machine'} onClick={()=>setSource('machine')}>GlobalScan replay</button>}
   <button aria-pressed={source==='ai'} onClick={()=>setSource('ai')}><SlidersHorizontal size={15}/>Live AI rules</button>
   <button aria-pressed={source==='qualifier'} onClick={()=>setSource('qualifier')}>Human vs AI · Q1–Q5</button>
  </div>}
  <div hidden={sensitivity||source!=='qualifier'}><Qualifier {...props} fruit={fruit} classes={classes} download={download} active={!sensitivity&&source==='qualifier'}/></div>
  {fruit==='plum'&&<div hidden={sensitivity||source!=='machine'}><Editor base={machineProfile(archive)} goLive={goLive}/></div>}
  <div hidden={!sensitivity&&source!=='ai'}><Editor sensitivity={sensitivity} base={exampleAI(fruit,classes)} goLive={goLive}/></div>
 </section>
}
