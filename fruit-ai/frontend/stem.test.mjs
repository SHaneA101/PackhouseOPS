import test from 'node:test';
import assert from 'node:assert/strict';
import {assessAI,exampleAI,validate,assess} from './grading.mjs';
import {comparePhoto,score} from './batchScore.mjs';
import {gradingEvidence} from './stem.mjs';
const p=exampleAI('plum',Array.from({length:11},(_,i)=>String(i)));
const d=(class_id,x=50)=>({class_id,confidence:.8,xyxy:[x-5,45,x+5,55]});
test('the stem never downgrades, including previously configured profiles',()=>{
 const old=structuredClone(p);old.rules[7].limits=[1,2,3,4];
 assert.deepEqual(validate(old,p).rules[7].limits,[null,null,null,null]);
 assert.equal(assessAI(old,[d(8)]).grade,null);
 assert.equal(assessAI(old,[d(8),d(0)]).grade,1);
 assert.equal(assess(old,{values:p.rules.map(r=>r.index===8?100:0)}).grade,1);
});
test('only bruises and soft spots count inside a qualifying stem',()=>{
 for(const id of [9,10])assert.equal(assessAI(p,[d(8),d(3),d(id)]).grade,3);
 assert.equal(assessAI(p,[d(8),d(3)]).grade,null);
 assert.equal(assessAI(p,[d(8),d(3,56)]).grade,4);
 assert.equal(assessAI(p,[{...d(8),confidence:.05},d(3)]).grade,4);
});
test('manual landmarks and dots filter class and location metrics consistently',()=>{
 const row={width:100,height:100,reviewed:true};
 const ids=[8,2,9,10];
 const marks=ids.map(class_id=>({class_id,xc:.5,yc:.5,w:0,h:0}));
 const result=comparePhoto({...row,marks,detections:ids.map(i=>d(i))},p);
 assert.deepEqual(result.reference,[9,10]);assert.deepEqual(result.predicted,[9,10]);
 assert.equal(score([result]).marks,2);assert.equal(result.inferred,3);
 assert.equal(comparePhoto({...row,marks:marks.slice(0,1)},p).inferred,null);
 const items=[.55,.65].map(x_center=>({class_id:2,x_center,y_center:.5,width:.1,height:.1}));
 assert.deepEqual(gradingEvidence(items,row,[marks[0]]),[items[1]]);
});
