import React,{useState} from 'react';
import {checksFor,stages,limits,evaluate,root} from './protocol.mjs';
import './protocol.css';

function Source({stage}){
 return <a href={stage.url} target="_blank" rel="noreferrer">Hortgro · {stage.id}. {stage.name} ↗</a>
}

export function ProtocolChecks({id,name}){
 const checks=checksFor(id);
 if(!checks.length)return null;
 return <details className="kc-guide protocol-hint" key={id}>
  <summary>Handling checks for {name}</summary>
  <p>PACK OS suggests these records for investigation. A photo alone cannot establish the cause.</p>
  {checks.map(stage=><div key={stage.id}><Source stage={stage}/><p>{stage.check}</p></div>)}
 </details>
}

const key='pack.plum.handling.v1';
function read(){
 try{return JSON.parse(localStorage.getItem(key))||[]}catch{return []}
}
const blank=()=>({lot:'',cultivar:'',status:{},notes:''});
export default function Protocol({classes}){
 const [records,setRecords]=useState(read);
 const [record,setRecord]=useState(()=>records[0]||blank());
 const [message,notify]=useState('');
 const [dirty,edit]=useState(false);
 const [defect,filter]=useState(0);
 function change(patch){
  setRecord({...record,...patch});edit(true);notify('');
 }
 function save(){
  if(!record.lot.trim()){notify('Enter a lot ID first.');return}
  const saved={...record,lot:record.lot.trim(),updated:new Date().toISOString()};
  const previous=records.find(r=>r.lot===saved.lot);
  if(previous&&previous.updated!==record.updated&&!window.confirm('Replace the saved checklist for '+saved.lot+'?'))return;
  const next=[saved,...records.filter(r=>r.lot!==saved.lot)];
  try{
   localStorage.setItem(key,JSON.stringify(next));
   setRecord(saved);setRecords(next);edit(false);notify('Lot saved in this browser.');
  }catch{notify('Unable to save. Check browser storage.')}
 }
 function load(lot){
  if(dirty&&!window.confirm('Discard unsaved checklist edits?'))return;
  setRecord(records.find(r=>r.lot===lot)||blank());edit(false);notify('');
 }
 const reviewed=stages.filter(s=>record.status[s.id]==='Checked').length;
 const flagged=stages.filter(s=>record.status[s.id]==='Follow up').length;
 return <div className="protocol">
  <section className="panel">
   <div className="grade-line"><h3>Plum handling record</h3>
    <a href={root} target="_blank" rel="noreferrer">Hortgro · Stone Handling Protocols ↗</a></div>
   <p>Use current cultivar, treatment and export instructions for each lot. These prompts support a human review. They do not certify compliance or change Q grades.</p>
   <div className="protocol-fields">
    <label>Saved lots<select value={records.find(r=>r.updated===record.updated)?.lot||''} onChange={e=>load(e.target.value)}>
     <option value="">New lot</option>{records.map(r=><option key={r.lot}>{r.lot}</option>)}</select></label>
    <label>Lot ID<input maxLength={100} value={record.lot} onChange={e=>change({lot:e.target.value})}/></label>
    <label>Cultivar<input maxLength={100} placeholder="e.g. Ruby Sun" value={record.cultivar} onChange={e=>change({cultivar:e.target.value})}/></label>
   </div>
   <div className="grade-tools">
    <button className="primary" onClick={save}>Save checklist</button>
    <button className="secondary" onClick={()=>load('')}>New lot</button>
    <span role="status">{message||(dirty?'Unsaved edits':record.updated?'Saved '+new Date(record.updated).toLocaleString():'Saved locally in this browser')}</span>
   </div>
  </section>
  <section className="panel">
   <h3>Elapsed time checks</h3>
   <p>Enter actual elapsed hours from your records. Verify exceptions in the linked sources.</p>
   <label className="protocol-special"><input type="checkbox" checked={!!record.special} onChange={e=>change({special:e.target.checked})}/> 1-MCP treatment or special cooling programme</label>
   <div className="protocol-fields">
    {limits.map(l=>{
     const result=evaluate(l,record[l.field],record.special);
     return <div key={l.id}>
      <label>{l.label} (h)<input type="number" min="0" step="any" value={record[l.field]??''} onChange={e=>change({[l.field]:e.target.value})}/></label>
      <strong data-attention={result!=='Within guideline'&&result!=='Missing time'}>{result}</strong>
      <p>{l.id===8&&record.special?'Check cultivar instructions':(l.strict?'Under ':'Up to ')+l.hours+' h'} · <Source stage={stages[l.id-1]}/></p>
     </div>
    })}
   </div>
  </section>
  <section className="panel">
   <div className="grade-line"><h3>Handling chain</h3><b>{reviewed} / 12 checked · {flagged} follow up</b></div>
   <label>Show checks related to<select value={defect} onChange={e=>filter(+e.target.value)}>
    <option value={0}>All stages</option>
    {classes.map((name,i)=>checksFor(i).length>0&&<option key={i} value={i}>{name}</option>)}
   </select></label>
   {(defect?checksFor(defect):stages).map(s=><div className="protocol-step" key={s.id}>
    <div><Source stage={s}/><p>{s.check}</p></div>
    <select aria-label={s.name+' status'} value={record.status[s.id]||'Pending'}
     onChange={e=>change({status:{...record.status,[s.id]:e.target.value}})}>
     <option>Pending</option><option>Checked</option><option>Follow up</option>
    </select>
   </div>)}
   <label>Lot notes and follow-up actions<textarea rows={3} value={record.notes} onChange={e=>change({notes:e.target.value})}/></label>
   <button className="primary" onClick={save}>Save lot and notes</button> <span role="status">{message}</span>
   <p>Summarised from Hortgro on 22 December 2026. Check the source for seasonal updates.</p>
  </section>
 </div>
}
