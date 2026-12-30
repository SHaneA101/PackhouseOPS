import test from 'node:test';
import assert from 'node:assert/strict';
import {makeMask,maskedDetection,maskedMark,findCapture,maskedChannel} from './fruitMask.mjs';
import {assessAI,exampleAI} from './grading.mjs';

const image={width:200,height:100,channel:'SOFT2',filename:'abc.tiff',original_name:'sample.SOFT2.tiff'};
const mask=makeMask({views:[0,100].map((x,i)=>({
 camera:'CENTER',position:i+1,bounds:[x,0,x+100,100],
 outlines:[[[x+10,30],[x+30,10],[x+90,10],[x+90,90],[x+10,90]]]
}))});
const detect=(xyxy,class_id=2)=>maskedDetection({xyxy,class_id,confidence:.9},mask);

test('background and strip-wide defects cannot be accepted or graded',()=>{
 for(const box of [[0,0,9,9],[0,0,180,95],[5,5,95,95],[0,0,200,100],[85,10,110,20]])
  assert.equal(detect(box),null);
 assert.equal(maskedDetection({xyxy:[30,30,40,40],class_id:2},[]),null);
 assert.equal(detect([130,20,150,40]).position,2);
 assert.equal(detect([10,10,90,90],0).class_id,0);
});

test('edge detection follows the silhouette in both inspection and annotation',()=>{
 const d=detect([10,10,40,40]);
 assert.equal(d.maskArea,700);
 assert.equal(d.polygon.length,5);
 const m=maskedMark({class_id:2,x_center:.125,y_center:.25,width:.15,height:.3},image,mask);
 assert.equal(m.polygon.length,5);
 const p=exampleAI('plum',['Healthy','Light','Dark']);
 p.rules[1].limits=[500,800,null,null];
 assert.equal(assessAI(p,[d]).grade,2);
 assert.equal(maskedMark({kind:'dot',x_center:.01,y_center:.01},image,mask),null);
});

test('associate masks only with the matching image and resolution',()=>{
 assert.equal(findCapture([image],'abc.jpg',image),image);
 assert.equal(findCapture([image],'sample.SOFT2.tiff',image),image);
 assert.equal(findCapture([image],'sample.SOFT2.tiff',{...image,width:201}),undefined);
 assert.equal(findCapture([image],'another.tiff',image),undefined);
 for(const channel of ['SOFT','SOFT2','IR','BINARYMASK'])assert(maskedChannel({channel}));
 assert(!maskedChannel({channel:'RGB'}));
});
