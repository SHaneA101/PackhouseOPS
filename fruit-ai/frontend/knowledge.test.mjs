import test from 'node:test';
import assert from 'node:assert/strict';
import {topics,examplesFor,cropFor,rgbFor,reviewFlag} from './knowledge.mjs';

test('only supported plum marks appear once per reviewed image',()=>{
 const rows=[1,2,3].map(id=>({id,reviewed:id!==2,fruit:id===3?'citrus':'plum'}));
 const marks=[{class_id:4},{class_id:4},{class_id:9}];
 const result=examplesFor(rows,{1:marks,2:marks,3:marks},4);
 assert.equal(result.length,1);
 assert.equal(result[0].found.length,2);
 assert.equal(result[0].row.id,1);
 assert.equal(examplesFor(rows,{1:marks},undefined).length,0);
 assert.ok(topics.filter(t=>t.internal).every(t=>!t.id));
 assert.deepEqual(topics.filter(t=>t.id).map(t=>t.id),[7,4,3,9,10]);
});
test('crops stay inside the camera image, even for edge dots',()=>{
 const row={width:1915,height:586};
 for(const x of [0,.5,1]){
  const box=cropFor(row,{x_center:x,y_center:x,width:0,height:0});
  assert.ok(box.x>=0&&box.y>=0&&box.x+box.w<=1&&box.y+box.h<=1);
  assert.ok(box.w>0&&box.h>0);
 }
});

test('flag conflicting boxes and match only aligned RGB captures',()=>{
 const row={fruit:'plum',capture:'a',width:1900,height:580,channel:'AI'};
 const mark={class_id:2,x_center:.5,y_center:.5,width:.2,height:.2};
 assert.match(reviewFlag(row,[mark,{...mark,class_id:4}],mark),/boundaries.*multiple/);
 const rgb={...row,channel:'RGB'};
 assert.equal(rgbFor([{...rgb,width:1910},{...rgb,capture:'b'},rgb],row),rgb);
});
