import test from 'node:test';
import assert from 'node:assert/strict';
import {reference,summarize,sample} from './qualifier.mjs';
import {exampleAI} from './grading.mjs';

test('50-image score includes abstentions and errors, comparable agreement excludes them',()=>{
 const rows=Array.from({length:50},(_,i)=>({human:i%5+1,ai:i%5+1}));
 rows[0].ai=2;rows[1].ai=null;rows[2].ai=null;rows[2].error='failed';
 const m=summarize(rows);
 assert.equal(m.score,'94.0%');assert.equal(m.agreement,'97.9%');
 assert.equal(m.review,1);assert.equal(m.errors,1);
 assert.equal(m.byGrade[0].score,'90.0%');assert.equal(m.byGrade[0].distribution[1],1);
 assert.equal(m.byGrade[4].score,'100.0%');
 assert.equal(summarize([]).score,'N/A');
 assert.equal(summarize([{human:5,ai:null}]).agreement,'N/A');
});
test('empty reviews need explicit grades and Q5 uses configured limits',()=>{
 const image={width:200,height:200,reviewed:true};
 const profile=exampleAI('plum',['Healthy','Light']);
 profile.rules[0].limits=[1,10,50,100];
 assert.equal(reference(image,[],profile),null);
 assert.equal(reference(image,[{class_id:0,width:0,height:0}],profile),1);
 assert.equal(reference(image,[{class_id:1,width:0,height:0}],profile),5);
});
test('sample picks 50 distinct images',()=>assert.equal(new Set(sample(Array.from({length:80},(_,i)=>i))).size,50));
