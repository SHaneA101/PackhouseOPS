import test from 'node:test';
import assert from 'node:assert/strict';
import {comparePhoto,score} from './batchScore.mjs';
import {exampleAI} from './grading.mjs';
const profile=exampleAI('plum',['Healthy','Light','Dark']);
const mark={xc:.5,yc:.5,w:.2,h:.2,class_id:1};
const d={class_id:1,confidence:.35,xyxy:[40,40,60,60]};
const sample={reviewed:true,marks:[mark],detections:[d],width:100,height:100};
const photo=patch=>comparePhoto({...sample,...patch},profile);

test('unreviewed images and errors do not influence human scores',()=>{
 const m=score([photo({reviewed:false}),photo({error:'timeout'}),photo({detections:[]})]);
 assert.equal(m.complete,2);assert.equal(m.reviewed,1);assert.equal(m.tp,0);
 assert.equal(m.fn,1);assert.equal(m.comparable,0);assert.equal(m.marks,1);
});
test('class presence and one-to-one location matches are separate',()=>{
 const m=score([photo({detections:[d,d]}),photo({marks:[{...mark,w:0,h:0}]}),photo({marks:[{...mark,xc:.1}]})]);
 assert.equal(m.tp,3);assert.equal(m.locations,2);assert.equal(m.predictions,4);assert.equal(m.duplicates,1);
});
test('absence of evidence never becomes an automatic healthy grade',()=>{
 const r=photo({marks:[],detections:[{...d,confidence:.1}]});
 assert.equal(r.ai.grade,null);assert.equal(r.inferred,null);
 assert.equal(score([r]).positive,0);
});

test('batch grades and matching use the same defect confidence minimums',()=>{
 const p=structuredClone(profile);
 p.rules[0].confidence=20;
 p.rules[1].confidence=80;
 const row=comparePhoto({...sample,detections:[{...d,confidence:.2},{...d,class_id:2}]},p);
 assert.equal(row.ai.grade,2);
 assert.equal(score([row]).tp,1);
 assert.equal(score([row]).predictions,1);
});
