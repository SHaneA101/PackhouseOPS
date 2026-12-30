import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {currentGuide} from './train-guide.js'
import {search} from '../JavaScript/guide-search.js'
import {handleProductivity, productivity} from './productivity.js'
import {canViewProductivity} from './ai-summary.js'

test('workflow index picks up new pages, revised controls and removals without indexing scripts or values',t=>{
  const root=mkdtempSync(join(tmpdir(),'pack-guide-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for(const name of ['Pages','PackerDashboard'])mkdirSync(join(root,name))
  const file=join(root,'Pages','example.html')
  const first=currentGuide(root)
  writeFileSync(file,'<title>Testing</title><button>Unstack</button><input value="secret"><script>hidden</script>')
  assert.equal(first.docs.length,0)
  const model=currentGuide(root)
  assert.equal(currentGuide(root),model)
  assert.equal(search(model,'unstack')[0].path,'Pages/example.html')
  assert.equal(search(model,'hidden secret').length,0)
  writeFileSync(file,'<title>Testing</title><button>Review <b>Dispatches</b></button>')
  assert.equal(search(currentGuide(root),'dispatches').length,1)
  assert.equal(search(currentGuide(root),'unstack').length,0)
  unlinkSync(file)
  assert.equal(currentGuide(root).docs.length,0)
})

function report(){
  const daily=[80,90,100,110,120,200,0,9999].map((cartons,i)=>({
    date:'2026-12-0'+(i+1),cartons,packedKg:cartons*5,orpheaKg:cartons*6
  })).reverse()
  return {from:'2026-12-01',to:'2026-12-08',daily,packers:[{name:'private'}]}
}
test('baseline uses only earlier packing days and updates on corrections',()=>{
  const input=report()
  const result=productivity(input)
  assert.equal(result.date,'2026-12-06')
  assert.equal(result.cartons.typical,100)
  assert.equal(result.cartons.change,100)
  assert.equal(result.cartons.unusual,true)
  assert.equal(result.kgPerCarton.value,5)
  assert.equal(result.samples,5)
  assert.equal(result.trend.length,6)
  assert.ok(!JSON.stringify(result).includes('private'))
  input.daily[2].cartons=95
  assert.equal(productivity(input).cartons.change,-5)
})
test('missing feeds, limited history and zero production do not invent a baseline',()=>{
  const input=report()
  input.orpheaUnavailableLines=['greenline']
  assert.equal(productivity(input).ratio,undefined)
  input.daily=input.daily.slice(0,5)
  assert.equal(productivity(input).cartons.typical,undefined)
  input.daily=[]
  assert.equal(productivity(input).date,null)
})
test('no production query for anonymous or maintenance-only requests',async t=>{
  let reads=0
  const call=authorization=>handleProductivity({headers:{authorization}},null,(_,status)=>status,()=>{reads++;return report()},canViewProductivity)
  assert.equal(await call(),401)
  let restricted=true
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.endsWith('has_role')?restricted:true))
  assert.equal(await call('Bearer token'),403)
  assert.equal(reads,0)
  restricted=false
  assert.equal(await call('Bearer token'),200)
  assert.equal(reads,1)
})
import {fetchProductivity} from '../JavaScript/guide-productivity.js'

test('older servers use the dashboard only after successful access checks and only on 404',async t=>{
  let status=404,restricted=false,canView=true,reads=0
  const client={
    auth:{getSession:async()=>({data:{session:{access_token:'test'}}})},
    rpc:async name=>({data:name==='has_permission'?canView:restricted})
  }
  globalThis.window={packhouseApiBase:'',packhouseSupabaseReady:Promise.resolve(client)}
  t.after(()=>{delete globalThis.window})
  t.mock.method(globalThis,'fetch',async path=>{
    if(path.endsWith('/productivity'))return Response.json({error:'Response '+status},{status})
    assert.equal(path,'/api/packer-dashboard/performance')
    reads++
    return Response.json(report())
  })
  restricted=true
  await assert.rejects(fetchProductivity(),/Dashboard access/)
  restricted=false
  canView=false
  await assert.rejects(fetchProductivity(),/Dashboard access/)
  canView=true
  for(status of [401,403,503])await assert.rejects(fetchProductivity(),/Response/)
  assert.equal(reads,0)
  status=404
  assert.deepEqual(await fetchProductivity(),productivity(report()))
  assert.equal(reads,1)
})
