import {makeMask,maskedChannel,maskedDetection} from './fruitMask.mjs';

export async function predictPhoto(api,image,model,signal){
 const path='/api/images/'+image.id;
 const data=await api(path+'/suggestions',{method:'POST',signal,
  headers:{'Content-Type':'application/json'},body:JSON.stringify({model_id:model.id,confidence:.05})});
 if(data.model_version!==model.version)throw Error('Model changed during run');
 const apply=maskedChannel(image);
 const mask=apply?makeMask(await api(path+'/views',{signal})):null;
 if(apply&&!mask.length)throw Error('No matching fruit mask');
 const detections=[];
 for(const item of [...data.suggestions,...(data.stem_context||[])]){
  const {x_center:x,y_center:y,width:w,height:h,class_id,confidence}=item;
  const raw={class_id,confidence,xyxy:[(x-w/2)*image.width,(y-h/2)*image.height,
   (x+w/2)*image.width,(y+h/2)*image.height]};
  const d=apply?maskedDetection(raw,mask):raw;
  if(d){
   const {polygon,...box}=d;
   detections.push(box);
  }
 }
 return {detections,excluded:data.suggestions.length+(data.stem_context?.length||0)-detections.length,classCount:data.class_count};
}
