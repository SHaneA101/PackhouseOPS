import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync,existsSync } from 'node:fs'
import { search } from '../JavaScript/guide-search.js'
import { handleFruit } from './fruit-ai.js'

const guide=JSON.parse(readFileSync(new URL('../assets/packhouse-guide.json',import.meta.url)))
test('Guide opens real workflows and distinguishes fruit photos from paperwork',()=>{
  for(const doc of guide.docs) assert.ok(existsSync(new URL('../'+doc.path.split('#')[0],import.meta.url)),doc.path)
  for (const [query,title] of [
    ['website learning','Website Learning'],['upload a plum photo','Dataset Manager'],['train a model from scratch','AI Training'],
    ['brix readings','Quality control'],['packing instruction logo','Packing instructions'],
    ['inspect fruit photo','Live Inspection'],['maintenance downtime','Maintenance history'],
    ['worker absence','Staffing, absence and absenteeism'],['daily production','Production reports']
  ]) assert.equal(search(guide,query)[0]?.title,title)
  assert.equal(search(guide,'zzzz').length,0)
})

test('AI gateway rejects anonymous requests and non-public service paths',async()=>{
  const call=pathname=>handleFruit({headers:{},method:'GET'},null,{pathname:'/api/fruit-ai'+pathname},(_,status)=>status,{})
  assert.equal(await call('/api/images'),401)
  for (const path of ['/files/fruit_ai.db','/files/models/model.pt','/files/images/../data','/docs','/files/labels/private.txt']) {
    assert.equal(await call(path),404)
  }
})

test('Training, annotations and promotion require QC write permission',async t=>{
  const actions=[]
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    actions.push(JSON.parse(opts.body))
    return Response.json(false)
  })
  for(const [method,path] of [['POST','training'],['PUT','images/4/annotations'],['POST','models/1/promote']]){
    const result=await handleFruit({method,headers:{authorization:'Bearer noaccess'}},null,{pathname:'/api/fruit-ai/api/'+path},(_,status)=>status,{})
    assert.equal(result,403)
  }
  assert.deepEqual(actions,Array(3).fill({required_module:'qc',required_action:'write'}))
})

test('Website learning distinguishes search and editing permissions',async t=>{
  const actions=[]
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    actions.push(JSON.parse(opts.body).required_action)
    return Response.json(false)
  })
  for(const route of ['search','preview','train','photo','remove']){
    const result=await handleFruit({method:'POST',headers:{authorization:'Bearer test-roles'}},null,
      {pathname:'/api/fruit-ai/api/learning/'+route},(_,status)=>status,{})
    assert.equal(result,403)
  }
  assert.deepEqual(actions,['view','write','write','write','write'])
})
