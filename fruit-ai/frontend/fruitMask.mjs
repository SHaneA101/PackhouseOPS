// Use the BinaryMask contours for this capture, even when Fruit border is hidden.
export const maskedChannel=image=>/^(SOFT2?|IR|BINARYMASK)$/i.test(image?.channel||'');

function area(poly){
 let sum=0;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  sum+=poly[j][0]*poly[i][1]-poly[i][0]*poly[j][1];
 }
 return Math.abs(sum)/2;
}

function contains(poly,x,y){
 let inside=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const [a,b]=poly[j], [c,d]=poly[i];
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
 }
 return inside;
}

// Clip the silhouette against all four edges of the prediction in source pixels.
function intersect(poly,box){
 for(let edge=0;edge<4&&poly.length;edge++){
  const axis=edge%2, bound=box[edge];
  const inside=p=>edge<2?p[axis]>=bound:p[axis]<=bound;
  const next=[];
  let prev=poly.at(-1);
  for(const p of poly){
   if(inside(p)!==inside(prev)){
    const t=(bound-prev[axis])/(p[axis]-prev[axis]);
    next.push([prev[0]+t*(p[0]-prev[0]),prev[1]+t*(p[1]-prev[1])]);
   }
   if(inside(p))next.push(p);
   prev=p;
  }
  poly=next;
 }
 return poly;
}

export function makeMask(layout){
 return (layout?.views||[]).flatMap(cell=>(cell.outlines||[]).map(points=>({
  points,bounds:cell.bounds,area:area(points),camera:cell.camera,position:cell.position
 }))).filter(s=>s.area>0);
}

export function maskedDetection(d,mask){
 const [l,t,r,b]=d.xyxy;
 const x=(l+r)/2,y=(t+b)/2;
 if(!(r>l&&b>t))return null;
 const fruit=mask.find(f=>{
  const [x1,y1,x2,y2]=f.bounds;
  return x>=x1&&x<x2&&y>=y1&&y<y2&&contains(f.points,x,y);
 });
 if(!fruit)return null;
 const polygon=intersect(fruit.points,d.xyxy);
 const overlap=area(polygon);
 // Avoid turning a camera strip, a background patch or a whole fruit into a defect.
 if(!overlap||overlap<(r-l)*(b-t)*.5)return null;
 if(d.class_id!==0&&overlap>=fruit.area*.7)return null;
 const xs=polygon.map(p=>p[0]),ys=polygon.map(p=>p[1]);
 const xyxy=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
 return {...d,xyxy,polygon,maskArea:overlap,camera:fruit.camera,position:fruit.position};
}

export function maskedMark(a,image,mask){
 const {width:w,height:h}=image;
 const x=a.x_center*w,y=a.y_center*h,dx=a.width*w/2,dy=a.height*h/2;
 if(a.kind==='dot')return mask.some(f=>contains(f.points,x,y))?a:null;
 const clipped=maskedDetection({xyxy:[x-dx,y-dy,x+dx,y+dy],class_id:a.class_id},mask);
 if(!clipped)return null;
 const [l,t,r,b]=clipped.xyxy;
 return {...a,x_center:(l+r)/(2*w),y_center:(t+b)/(2*h),width:(r-l)/w,height:(b-t)/h,
  polygon:clipped.polygon.map(([px,py])=>[px/w,py/h])};
}

export function findCapture(library,name,image){
 const stem=name.replace(/\.[^.]+$/,'').toLowerCase();
 return library.find(row=>row.width===image.width&&row.height===image.height&&
  [row.filename,row.original_name].some(f=>f.replace(/\.[^.]+$/,'').toLowerCase()===stem));
}

export function maskStyle(d){
 if(!d.polygon)return {};
 const [l,t,r,b]=d.xyxy;
 return {clipPath:'polygon('+d.polygon.map(([x,y])=>
  (100*(x-l)/(r-l))+'% '+(100*(y-t)/(b-t))+'%').join(',')+')'};
}
