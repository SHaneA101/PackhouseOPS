import {gradingEvidence} from './stem.mjs';
import {assess,assessAI,meetsConfidence} from './grading.mjs';

function labels(items){
 return [...new Set(items.map(d=>d.class_id).filter(n=>n>0))].sort((a,b)=>a-b);
}

// One prediction may account for at most one mark of the same class.
function locationScore(row,visible){
 const truth=row.reviewed?row.marks.filter(b=>b.class_id>0):[];
 const predictions=visible.filter(d=>d.class_id>0).sort((a,b)=>b.confidence-a.confidence);
 const unused=new Set(truth);
 let hits=0,duplicates=0;
 for(const d of predictions){
  const [l,t,r,b]=d.xyxy;
  let best=null,overlap=0;
  for(const m of unused){
   if(m.class_id!==d.class_id)continue;
   const x=m.xc*row.width,y=m.yc*row.height,w=m.w*row.width,h=m.h*row.height;
   const common=Math.max(0,Math.min(r,x+w/2)-Math.max(l,x-w/2))*
                Math.max(0,Math.min(b,y+h/2)-Math.max(t,y-h/2));
   const iou=w&&h?common/(w*h+(r-l)*(b-t)-common):
    Number(x>=l&&x<=r&&y>=t&&y<=b);
   if(iou>=.5&&iou>overlap){best=m;overlap=iou}
  }
  if(best){
   unused.delete(best);hits++;
   if(best.w&&overlap>=.999)duplicates++;
  }
 }
 return {hits,duplicates,marks:truth.length,predictions:predictions.length};
}

export function comparePhoto(row,profile){
 const visible=gradingEvidence((row.detections||[]).filter(d=>meetsConfidence(profile,d)));
 row={...row,marks:gradingEvidence(row.marks||[],row)};
 const predicted=labels(visible);
 const reference=row.reviewed?labels(row.marks):null;
 const ai=row.error?{grade:null,reason:row.error}:assessAI(profile,visible);
 // Reviewed empties count as no recorded defects, never as a signed-off Q1.
 let inferred=null;
 if(row.reviewed&&row.marks.length){
  const values=profile.rules.map(()=>0);
  for(const b of row.marks){
   const i=profile.rules.findIndex(rule=>rule.index===b.class_id);
   if(i<0)continue;
   const area=b.w===0&&b.h===0?16*16:b.w*row.width*b.h*row.height;
   values[i]=Math.max(values[i],area);
  }
  inferred=assess(profile,{values}).grade;
 }
 const matches=reference&&!row.error?reference.join(',')===predicted.join(','):null;
 return {...row,predicted,reference,ai,inferred,matches,visible,location:locationScore(row,visible)};
}

export function score(rows){
 const complete=rows.filter(r=>!r.error);
 const reviewed=complete.filter(r=>r.reviewed);
 const positives=reviewed.filter(r=>r.reference.length);
 const comparable=reviewed.filter(r=>r.inferred&&r.ai.grade);
 const perClass={};
 let tp=0,fp=0,fn=0;
 for(const r of reviewed){
  for(const id of new Set([...r.predicted,...r.reference])){
   const c=perClass[id]??={tp:0,fp:0,fn:0};
   if(!r.predicted.includes(id)){fn++;c.fn++}
   else if(!r.reference.includes(id)){fp++;c.fp++}
   else{tp++;c.tp++}
  }
 }
 const sum=key=>reviewed.reduce((n,r)=>n+r.location[key],0);
 return {locations:sum("hits"),duplicates:sum("duplicates"),marks:sum("marks"),predictions:sum("predictions"),total:rows.length,complete:complete.length,reviewed:reviewed.length,positive:positives.length,
  exact:reviewed.filter(r=>r.matches).length,positiveExact:positives.filter(r=>r.matches).length,
  hit:positives.filter(r=>r.predicted.some(c=>r.reference.includes(c))).length,
  empty:reviewed.filter(r=>!r.marks.length).length,
  graded:complete.filter(r=>r.ai.grade).length,comparable:comparable.length,
  agree:comparable.filter(r=>r.ai.grade===r.inferred).length,
  tp,fp,fn,perClass};
}

export function pct(n,d){return d?(100*n/d).toFixed(1)+'%':'N/A'}
export function grade(q){return q?'Q'+q:'Review'}
export function csv(rows,classes,profile,model){
 const quote=v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
 const table=[['Image ID','Filename','Capture','Channel','Model','Profile','Confidence %','Reviewed','Model dataset capture',
 'AI grade','AI reason','Highest confidence %','AI defects','Human marks','Derived Q from marks','Same defect classes','Matched locations','Human defect marks','Near-identical boxes','Excluded','Error']];
 for(const r of rows){
  table.push([r.id,r.original_name,r.capture,r.channel,model.version,profile.name,profile.confidence,r.reviewed,
   r.seen==null?'unknown':r.seen,r.error?'Error':grade(r.ai.grade),r.ai.reason,
   r.detections?.length?(100*Math.max(...r.detections.map(d=>d.confidence))).toFixed(2):'',
   r.predicted.map(i=>classes[i]).join('; '),r.reviewed?[...new Set(r.marks.map(b=>classes[b.class_id]))].join('; ')||'No marks':'Unreviewed',
   r.inferred?grade(r.inferred):'',r.matches==null?'':!r.predicted.length&&!r.reference.length?'No defects recorded':r.matches,r.reviewed?r.location.hits:'',r.reviewed?r.location.marks:'',r.reviewed?r.location.duplicates:'',r.excluded??'',r.error||'']);
 }
 return table.map(line=>line.map(quote).join(',')).join('\r\n');
}
