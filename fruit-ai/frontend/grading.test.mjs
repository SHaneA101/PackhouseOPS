import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {exampleAI,assess,assessAI,validate,machineProfile,fromGlobalScan} from './grading.mjs';

const archive=JSON.parse(readFileSync(new URL('./rubySun.json',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const base=machineProfile(archive);
const ai=exampleAI('plum',['Healthy','Light','Dark','Rot','Split','Scar','Insect','Sunburn','Stem','Bruising','Soft spots']);
test('200 distinct historical records agree with their machine grade',()=>{
 assert.equal(archive.records.length,200);
 assert.equal(new Set(archive.records.map(r=>r.id)).size,200);
 for(const row of archive.records)assert.equal(assess(base,row).grade,row.recorded,row.id);
 assert.equal(archive.records.filter(r=>r.double).length,2);
});
test('thresholds are inclusive, Q5 can be configured and worst rule wins',()=>{
 const p=structuredClone(base);
 p.rules[1].limits[3]=1200;
 validate(p,base);
 for(const [value,grade] of [[0,1],[384.99,1],[385,2],[580,3],[870,4],[1200,5]]){
  const values=p.rules.map(()=>0);values[1]=value;
  assert.equal(assess(p,{values}).grade,grade);
 }
 assert.equal(assess(p,{values:[400,1250,0,0,0,0,0,0,0],double:true}).grade,5);
 assert.equal(base.rules[1].limits[3],null);
});
test('reject malformed profiles and missing measurements',()=>{
 for(const edit of [p=>p.rules[1].limits[3]=100,p=>p.rules[0].limits[0]=-1,p=>p.fruit='citrus',p=>p.rules.pop()]){
  const p=structuredClone(base);edit(p);assert.throws(()=>validate(p,base));
 }
 assert.equal(assess(base,{values:[]}).grade,null);
 assert.equal(assess(base,{...archive.records[0],failed:true}).grade,null);
 assert.throws(()=>fromGlobalScan({},base.rules,'missing'));
});
test('low-confidence and absent evidence require review, healthy evidence supports Q1',()=>{
 assert.equal(assessAI(ai,[]).grade,null);
 assert.equal(assessAI(ai,[{class_id:3,confidence:.34}]).grade,null);
 assert.equal(assessAI(ai,[{class_id:0,confidence:.35}]).grade,1);
 assert.equal(assessAI(ai,[{class_id:14,confidence:.8}]).grade,null);
});
test('repeat views use maximum area and never add to a downgrade',()=>{
 const p=structuredClone(ai);
 p.rules[8].limits=[50,100,150,200];
 const d={class_id:9,xyxy:[1,1,10,11],confidence:.8};
 assert.equal(assessAI(p,[d,d,d]).grade,2);
 assert.equal(assessAI(p,[d,{...d,xyxy:[0,0,20,10]}]).grade,5);
});
test('DOUBLES retains existing AI profiles and requires review until configured',()=>{
 const current=exampleAI('plum',['Healthy',...ai.rules.map(rule=>rule.name),'DOUBLES']);
 const upgraded=validate(ai,current);
 assert.deepEqual(upgraded.rules.slice(0,-1),ai.rules);
 assert.equal(upgraded.rules.at(-1).index,11);
 const detection={class_id:11,xyxy:[2,5,10,20],confidence:.95};
 assert.equal(assessAI(upgraded,[detection]).grade,null);
 upgraded.rules.at(-1).limits[2]=1;
 assert.equal(assessAI(upgraded,[detection]).grade,4);
});

test('per-defect minimums survive export and apply inclusively without changing other classes',()=>{
 const p=structuredClone(ai);
 p.rules[0].confidence=20;
 p.rules[1].confidence=70;
 const saved=validate(JSON.parse(JSON.stringify(p)),ai);
 const grade=(class_id,confidence)=>assessAI(saved,[{class_id,confidence,xyxy:[0,0,10,10]}]).grade;
 assert.equal(grade(1,.2),2);
 assert.equal(grade(2,.69),null);
 assert.equal(grade(2,.7),3);
 assert.equal(grade(3,.34),null);
 assert.equal(grade(0,.35),1);
 for(const bad of [4,96,7.5,null,'35']){
  p.rules[0].confidence=bad;
  assert.throws(()=>validate(p,ai),/confidence/);
 }
});
