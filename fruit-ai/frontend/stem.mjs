// Preserve the detector's class IDs, including the stem landmark.
export const STEM=8;
export function isDamageAtStem(id){return id===9||id===10}

function bounds(item,image){
 if(item.xyxy)return item.xyxy;
 const x=item.x_center??item.xc,y=item.y_center??item.yc;
 const dx=(item.width??item.w)/2||8/image.width;
 const dy=(item.height??item.h)/2||8/image.height;
 return [x-dx,y-dy,x+dx,y+dy];
}

// Use coordinates in the full capture. A stem cannot suppress an adjacent
// mark just because the edges of the two boxes happen to overlap.
export function gradingEvidence(items,image,landmarks=[]){
 const regions=[...items,...landmarks].filter(d=>d.class_id===STEM&&
  (d.xyxy||image)).map(d=>bounds(d,image));
 return items.filter(d=>{
  if(d.class_id===STEM)return false;
  if(!regions.length||d.class_id===0||isDamageAtStem(d.class_id))return true;
  if(!image&&!d.xyxy)return true;
  const [l,t,r,b]=bounds(d,image),x=(l+r)/2,y=(t+b)/2;
  return !regions.some(([left,top,right,bottom])=>x>=left&&x<=right&&y>=top&&y<=bottom);
 });
}

export function visibleEvidence(items,minimum){
 return gradingEvidence(items.filter(d=>d.confidence>=minimum));
}
