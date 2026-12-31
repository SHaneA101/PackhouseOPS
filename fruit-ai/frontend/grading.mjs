import {STEM,gradingEvidence} from './stem.mjs';
// Pure functions shared by the rule editor, replay and inspection.
// Stored limits are the inclusive minimums for Q2, Q3, Q4 and Q5.
const DOUBLES=11;
export const grades=[1,2,3,4,5];
export function exampleAI(fruit,classes){
 // Illustrative class-presence rules only. Pixel area is not GlobalScan area.
 const severity=[0,2,3,4,3,2,3,2,0,3,3];
 return {source:'ai',fruit,name:'Example · '+fruit,confidence:35,double:null,
  rules:classes.slice(1).map((name,i)=>({name,index:i+1,
   limits:[2,3,4,5].map(q=>severity[i+1]===q?1:null)}))};
}

export function machineProfile(data){
 return {source:'machine',fruit:'plum',name:'Ruby Sun',double:4,
  rules:data.rules.map(r=>({...r,limits:r.limits.map(v=>v===99999?null:v)}))};
}

export function validate(profile,template){
 // Retain saved AI thresholds when upgrading the pre-DOUBLES profile.
 if(template.source==='ai' && template.rules.at(-1)?.index===DOUBLES &&
    Array.isArray(profile?.rules) && profile.rules.length===template.rules.length-1){
  profile={...profile,rules:[...profile.rules,structuredClone(template.rules.at(-1))]};
 }
 if(profile?.source!==template.source||profile.fruit!==template.fruit ||
    !Array.isArray(profile.rules)||profile.rules.length!==template.rules.length)
  throw Error('Choose the matching project and rule type.');
 if(typeof profile.name!=='string'||!profile.name.trim()||profile.name.length>64)
  throw Error('Enter a profile name of 1 to 64 characters.');
 if(profile.source==='ai'&&(!Number.isInteger(profile.confidence)||profile.confidence<5||profile.confidence>95))
  throw Error('Set grading confidence between 5% and 95%.');
 if(profile.double!==null&&!grades.includes(profile.double))throw Error('Invalid double-fruit grade.');
 let enabled=false;
 profile.rules.forEach((r,i)=>{
  const base=template.rules[i];
  if(!r||r.index!==base.index||r.name!==base.name||!Array.isArray(r.limits)||r.limits.length!==4)
   throw Error('The defect list differs from the selected profile.');
  if(profile.source==='ai'&&r.index===STEM)return;
  if(profile.source==='ai'&&r.confidence!==undefined&&
     (!Number.isInteger(r.confidence)||r.confidence<5||r.confidence>95))
   throw Error(r.name+' confidence must be a whole percentage from 5 to 95.');
  let previous=0;
  for(const value of r.limits){
   if(value===null)continue;
   if(!Number.isFinite(value)||value<=previous)
    throw Error(r.name+' limits must be positive and increase from left to right.');
   previous=value;enabled=true;
  }
 });
 if(profile.source==='ai')profile={...profile,rules:profile.rules.map(r=>
  r.index===STEM?{...r,limits:[null,null,null,null]}:r)};
 if(!enabled)throw Error('Enter at least one grade limit.');
 return profile;
}

export const storageKey=p=>'pack.grading.v1.'+p.source+'.'+p.fruit;
export function loadProfile(base){
 const json=localStorage.getItem(storageKey(base));
 return json?validate(JSON.parse(json),base):base;
}

function review(reason){return {grade:null,reason,hits:[]}}
export function assess(profile,record){
 if(record.failed)return review('Processing failed. Inspect manually.');
 if(!Array.isArray(record.values)||record.values.length!==profile.rules.length||
  record.values.some(v=>!Number.isFinite(v)||v<0))return review('Missing or invalid defect measurements.');
 if(profile.source==='ai' && profile.rules.some((rule,i)=>
   rule.index===DOUBLES && record.values[i]>0 && rule.limits.every(limit=>limit===null)))
  return review('DOUBLES detected. Review manually until grading limits are configured.');
 const hits=[];
 if(record.double){
  if(!profile.double)return review('Double fruit needs manual review.');
  hits.push({name:'Double fruit',grade:profile.double});
 }
 profile.rules.forEach((rule,i)=>{
  if(profile.source==='ai'&&rule.index===STEM)return;
  const value=record.values[i];
  if(!value)return;
  let grade=1,limit=null;
  rule.limits.forEach((min,j)=>{
   if(min!==null&&value>=min){grade=j+2;limit=min}
  });
  hits.push({name:rule.name,grade,value,limit});
 });
 hits.sort((a,b)=>b.grade-a.grade);
 const grade=hits[0]?.grade||1;
 return {grade,hits,reason:grade===1?'No downgrade limit reached.':
  hits.filter(h=>h.grade===grade).map(h=>h.name).join(' + ')};
}

export function meetsConfidence(profile,d){
 const rule=d.class_id===STEM?null:profile.rules.find(r=>r.index===d.class_id);
 return d.confidence>=(rule?.confidence??profile.confidence)/100;
}

export function assessAI(profile,detections){
 const values=profile.rules.map(()=>0);
 let count=0;
 const qualifying=detections.filter(d=>d.class_id!==STEM||meetsConfidence(profile,d));
 for(const d of gradingEvidence(qualifying)){
  if(!Number.isFinite(d.confidence)||d.confidence<0||d.confidence>1)return review('Invalid confidence.');
  if(!meetsConfidence(profile,d))continue;
  count++;
  if(d.class_id===0)continue;
  const index=profile.rules.findIndex(r=>r.index===d.class_id);
  if(index<0||!Array.isArray(d.xyxy)||d.xyxy.length!==4||!d.xyxy.every(Number.isFinite))
   return review('Unrecognised detection. Check the model.');
  const [x,y,right,bottom]=d.xyxy;
  if(right<=x||bottom<=y)return review('Invalid detection bounds.');
  // Repeated camera views must not multiply the measured area.
  values[index]=Math.max(values[index],d.maskArea??(right-x)*(bottom-y));
 }
 if(!count)return review('No prediction meets the grading confidence. Inspect manually.');
 return {...assess(profile,{values}),count};
}

export function fromGlobalScan(data,rules,id){
 if(!Array.isArray(data?.defectsResult)||data.defectsResult.length!==49||
    typeof data.doubleFruit!=='boolean'||typeof data.detectedDouble!=='boolean'||
    typeof data.processingFailed!=='boolean')throw Error('Choose a Ruby Sun GlobalScan result JSON with 49 measurements.');
 const recorded=Number.isInteger(data.qualiteexterne_resultat)?data.qualiteexterne_resultat+1:null;
 return {id,values:rules.map(r=>data.defectsResult[r.index]),double:data.doubleFruit||data.detectedDouble,
  failed:data.processingFailed,recorded:grades.includes(recorded)?recorded:null};
}
