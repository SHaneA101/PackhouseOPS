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

test('only managers can access images, training, model changes and website learning',async t=>{
  const actions=[]
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.ok(url.endsWith('/rest/v1/rpc/has_role'))
    assert.equal(opts.headers.authorization,'Bearer noaccess')
    actions.push(JSON.parse(opts.body))
    return Response.json(false)
  })
  for(const [method,path] of [
    ['GET','files/batches/rubySun.json'],['GET','api/images'],['GET','api/models'],
    ['POST','api/predict'],['POST','api/training'],['PUT','api/images/4/annotations'],
    ['POST','api/models/1/promote'],['POST','api/learning/search'],['POST','api/learning/train']
  ]){
    const result=await handleFruit({method,headers:{authorization:'Bearer noaccess'}},null,
      {pathname:'/api/fruit-ai/'+path},(_,status)=>status,{})
    assert.equal(result,403)
  }
  assert.deepEqual(actions,Array(9).fill({required_role:'manager'}))
})

test('an unavailable role check denies access before starting Python',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({error:'unavailable'},{status:503}))
  assert.equal(await handleFruit({method:'POST',headers:{authorization:'Bearer unavailable'}},null,
    {pathname:'/api/fruit-ai/api/training'},(_,status)=>status,{}),403)
})
