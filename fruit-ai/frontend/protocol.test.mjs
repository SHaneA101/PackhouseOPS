import test from 'node:test';
import assert from 'node:assert/strict';
import {checksFor,stages,evaluate,limits} from './protocol.mjs';
test('handling checks only for supported defects and not stem landmarks',()=>{
 assert.equal(new Set(stages.map(s=>s.url)).size,12);
 for(const id of [0,8,undefined])assert.deepEqual(checksFor(id),[]);
 assert.deepEqual(checksFor(9).map(s=>s.id),[3,4,5,6]);
 assert.ok(checksFor(10).some(s=>s.id===8));
});
test('general plum timing checks preserve strict and inclusive limits',()=>{
 const [pack,pallet,cool]=limits;
 for(const limit of limits){
  assert.equal(evaluate(limit,''),'Missing time');
  assert.equal(evaluate(limit,-1),'Invalid time');
  assert.equal(evaluate(limit,limit.hours+.01),'Review delay');
 }
 assert.equal(evaluate(pack,'12'),'Within guideline');
 assert.equal(evaluate(pallet,3),'Within guideline');
 assert.equal(evaluate(cool,24),'Review delay');
 assert.equal(evaluate(cool,23.99),'Within guideline');
 assert.equal(evaluate(cool,23,true),'Check special programme');
});
