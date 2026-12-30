import {grades} from './grading.mjs';
import {comparePhoto,pct} from './batchScore.mjs';

export function reference(image,annotations,profile){
 const marks=annotations.map(a=>({class_id:a.class_id,xc:a.x_center,yc:a.y_center,w:a.width,h:a.height}));
 return comparePhoto({...image,marks,detections:[]},profile).inferred;
}

export function summarize(rows){
 const count=items=>{
  const matches=items.filter(r=>r.ai===r.human&&grades.includes(r.human)).length;
  const graded=items.filter(r=>grades.includes(r.ai)).length;
  return {total:items.length,matches,graded,score:pct(matches,items.length),agreement:pct(matches,graded),
   errors:items.filter(r=>r.error).length,review:items.filter(r=>!r.ai&&!r.error).length,
   distribution:grades.map(g=>items.filter(r=>r.ai===g).length)};
 };
 return {...count(rows),byGrade:grades.map(g=>count(rows.filter(r=>r.human===g)))};
}

export function sample(items){
 const pool=items.slice();
 for(let i=pool.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [pool[i],pool[j]]=[pool[j],pool[i]];
 }
 return pool.slice(0,50);
}
