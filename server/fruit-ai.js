import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

const root = fileURLToPath(new URL('../', import.meta.url))
const workspace = resolve(root, '../PACK-OS-AI-Fruit-Intelligence-MVP')
const archive = join(workspace, 'PACK-OS-AI-Fruit-Intelligence-Phase3', 'backend')
const secret = randomUUID()
let service

export function startFruitService() {
  if (service) return service
  const python = process.env.FRUIT_AI_PYTHON || join(archive, '.venv/Scripts/python.exe')
  const data = process.env.FRUIT_AI_DATA || join(workspace, 'Packhouse-Data')
  if (!existsSync(join(data, 'fruit_ai.db'))) throw new Error('Import the PACK OS archive first.')
  const child = spawn(python, ['-B', join(root, 'fruit-ai/backend/service.py')], {
    cwd: data, windowsHide: true, stdio: ['pipe','pipe','inherit'],
    env: { ...process.env, DATABASE_URL: 'sqlite:///' + join(data,'fruit_ai.db').replaceAll('\\','/'),
      DATA_DIR: data, FRUIT_AI_SECRET: secret, PYTHONUTF8:'1', YOLO_OFFLINE:'true' }
  })
  service = new Promise((ready, fail) => {
    const timer = setTimeout(() => { child.kill(); fail(new Error('AI startup timed out')) }, 45000)
    const lines = createInterface({input:child.stdout})
    lines.on('line', line => {
      if (!/^READY [0-9]+$/.test(line)) return
      clearTimeout(timer)
      ready({base:'http://127.0.0.1:'+line.slice(6), secret})
    })
    child.once('error', fail)
    child.once('close', () => {
      clearTimeout(timer)
      service = undefined
      fail(new Error('Fruit service stopped'))
    })
  })
  return service
}

const permissions = new Map()
async function allowed(authorization, action) {
  if (!/^Bearer [^ ]+$/.test(authorization || '')) return false
  const key = action + authorization
  const now = Date.now()
  for (const [id,expires] of permissions) if (expires <= now) permissions.delete(id)
  if (permissions.has(key)) return true
  const url = process.env.SUPABASE_URL || 'https://myxznzkizjochlcrjyqu.supabase.co'
  const apikey = process.env.SUPABASE_ANON_KEY || 'sb_publishable_H8pyeFmgHqFjxJpACLdJMQ_hjV5ZhO9'
  const res = await fetch(url+'/rest/v1/rpc/has_permission', {
    method:'POST', headers:{authorization,apikey,'Content-Type':'application/json'},
    body:JSON.stringify({required_module:'qc',required_action:action}), signal:AbortSignal.timeout(8000)
  })
  if (!res.ok || await res.json() !== true) return false
  permissions.set(key, now+15000)
  return true
}

const routes = {
  GET: /^\/(api\/(learning|health|stats|models|classes|training|images(\/\d+\/(views|annotations))?)|files\/((images|previews)\/[\w-]+\.(jpg|png|jpeg|webp)|batches\/(plum|citrus|rubySun)\.json))$/,
  POST: /^\/api\/(learning\/(preview|train|remove|search|photo)|predict|training|images|models\/\d+\/promote|images\/\d+\/(review|suggestions|defect-mask))$/,
  PUT: /^\/api\/images\/\d+\/annotations$/,
}

export async function handleFruit(request, response, url, json, cors) {
  const path = url.pathname.slice('/api/fruit-ai'.length)
  if (!routes[request.method]?.test(path)) return json(response,404,{detail:'Unknown AI endpoint.'})
  const action = request.method==='GET' || ['/api/predict','/api/learning/search'].includes(path) ? 'view' : 'write'
  try {
    if (!request.headers.authorization) return json(response,401,{detail:'Sign in to use Fruit Intelligence.'})
    if (!await allowed(request.headers.authorization,action)) return json(response,403,{detail:'QC '+action+' permission required.'})
    const {base, secret} = await startFruitService()
    const headers = {'x-workspace-key':secret}
    const opts = {method:request.method, headers, redirect:'error',signal:AbortSignal.timeout(100000)}
    if (request.method!=='GET') {
      headers['content-type']=request.headers['content-type'] || 'application/json'
      const chunks=[]
      let size=0
      for await (const chunk of request) {
        size+=chunk.length
        if (size>21*1024*1024) return json(response,413,{detail:'Upload a photo under 20 MB.'})
        chunks.push(chunk)
      }
      opts.body=Buffer.concat(chunks)
    }
    const upstream=await fetch(base+path+url.search,opts)
    const body=Buffer.from(await upstream.arrayBuffer())
    response.writeHead(upstream.status,{...cors,'Cache-Control':'private, no-store',
      'Content-Type':upstream.headers.get('content-type') || 'application/octet-stream','X-Content-Type-Options':'nosniff'})
    response.end(body)
  } catch (err) {
    console.error('Fruit Intelligence:',err.message)
    json(response,503,{detail:'Fruit Intelligence unavailable. Check the local Python service and QC access.'})
  }
}
