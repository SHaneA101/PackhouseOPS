import {fetchProductivity,renderProductivity} from './guide-productivity.js'
import {search,terms} from './guide-search.js'

const manager=await window.packhouseIsManager?.().catch(()=>false)
const base=new URL('../',import.meta.url)
const host=document.createElement('div')
host.id='packhouseGuide'
const ui=host.attachShadow({mode:'open'})
ui.innerHTML=`
<style>
:host{position:fixed;right:16px;bottom:14px;z-index:1000;font:14px/1.45 "Segoe UI",sans-serif;color:#182f27;color-scheme:light}
button,input{font:inherit}
button{cursor:pointer;border:0;border-radius:30px;background:#154e3d;color:white;padding:10px 16px;font-weight:650}
#launch{box-shadow:0 4px 16px #0003;border:1px solid #a6cabb}
dialog{box-sizing:border-box;width:min(540px,94vw);max-height:82vh;overflow:auto;border:1px solid #c2d4cc;border-radius:16px;background:white;color:inherit;padding:22px;box-shadow:0 20px 80px #0003}
dialog::backdrop{background:#0b251c88}
header{display:flex;justify-content:space-between;align-items:center}
h2{margin:0;font-size:20px}p{margin:8px 0 15px;color:#466353}
#close{background:#e8f1ed;color:#153b30;padding:6px 12px}
input{box-sizing:border-box;width:100%;padding:12px;border:1px solid #7ca093;border-radius:8px;background:#f6faf8;color:#172f22}
a{display:block;text-decoration:none;color:#184c39;padding:14px 6px;border-bottom:1px solid #dce8e1}
a:hover{background:#eff6f2}
span{display:block;color:#384b44;margin-top:5px}
nav{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
nav button[aria-pressed=false]{background:#edf4f0;color:#17382b}
#websiteSearch,#matches>button{margin-top:12px}
nav button{font-size:13px;padding:9px 12px}
#refresh{padding:7px 14px}
h3{font-size:14px;margin:16px 0 8px}
.readings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.readings div{padding:12px;background:#eff6f0;border-radius:12px}
.readings strong{display:block;font-size:20px}
.readings span,small{font-size:12px;color:#41584d}
.bars{display:flex;gap:6px;overflow-x:auto;padding:10px 0}
.bars div{display:grid;align-content:end;justify-items:center;flex:1;min-width:48px;gap:4px}
.bars i{display:block;width:70%;background:#317659;border-radius:5px 5px 0 0}
.bars div:last-child i{background:#91c852}
.observations p{border-left:3px solid #8fc458;padding-left:12px;color:#17382b}
@media(max-width:490px){dialog{padding:15px}.readings strong{font-size:17px}.readings div{padding:9px;overflow-wrap:anywhere}nav button{padding:8px;font-size:12px}}
#matches a{overflow-wrap:anywhere}
@media print{ :host{display:none} }
</style>
<button id="launch" title="Open PACK OS Guide (Ctrl+K)" aria-haspopup="dialog">PACK OS Guide</button>
<dialog aria-labelledby="guide-title">
<header><h2 id="guide-title">PACK OS Guide</h2><button id="close" aria-label="Close guide">&times;</button></header>
<p id="description">Search workflows on this device.</p>
<nav aria-label="Guide sources"><button id="workflows" aria-pressed="true">Workflows</button><button id="productivity" aria-pressed="false">Productivity</button><button id="websites" aria-pressed="false">Website learning</button></nav>
<input type="search" autofocus aria-label="Find a workflow" placeholder="How do I upload a packing instruction?">
<button hidden id="refresh">Refresh insights</button>
<button hidden id="websiteSearch">Search websites</button>
<div id="matches" aria-live="polite"></div>
</dialog>`
ui.getElementById('websites').hidden=!manager
const dialog=ui.querySelector('dialog')
const input=ui.querySelector('input')
const list=ui.getElementById('matches')
let model
let mode='workflows'
let searchId=0
const websiteSearch=ui.getElementById('websiteSearch')
const refresh=ui.getElementById('refresh')
const description=ui.getElementById('description')
function choose(next){
  searchId++
  mode=next
  for(const id of ['workflows','websites','productivity'])ui.getElementById(id).setAttribute('aria-pressed',String(id===mode))
  websiteSearch.hidden=mode!=='websites'
  input.hidden=mode==='productivity'
  refresh.hidden=!input.hidden
  input.maxLength=300
  input.placeholder=mode==='websites'?'Search reviewed website text':'How do I upload a packing instruction?'
  description.textContent=mode==='websites'?'Search approved passages on your packhouse server.':mode==='productivity'?'Compare recorded output against your recent packing days.':'Search current workflows and controls.'
  if(mode==='productivity'){
    refresh.focus()
    loadInsights()
  }else{
    display()
    input.focus()
  }
}
for(const id of ['workflows','websites','productivity'])ui.getElementById(id).onclick=()=>choose(id)
async function loadInsights(){
  const id=++searchId
  refresh.disabled=true
  list.textContent='Checking recent production…'
  try{
    const result=await fetchProductivity()
    if(id===searchId)renderProductivity(list,result,base)
  }catch(error){
    if(id===searchId)list.textContent=error.message
  }finally{
    if(id===searchId)refresh.disabled=false
  }
}
refresh.onclick=loadInsights
dialog.addEventListener('close',()=>{searchId++;list.replaceChildren()})
async function searchWebsites(){
  const query=input.value.trim()
  if(!query)return
  const id=++searchId
  list.textContent='Searching reviewed sources…'
  try{
    const client=await window.packhouseSupabaseReady
    const session=(await client?.auth.getSession())?.data?.session
    if(!session)throw Error('Sign in to search website sources.')
    const response=await fetch('/api/fruit-ai/api/learning/search',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
      body:JSON.stringify({query})
    })
    if(!response.ok)throw Error(response.status===403?'Manager access required.':'Website search unavailable.')
    const hits=await response.json()
    if(id!==searchId)return
    list.replaceChildren()
    for(const hit of hits){
      if(new URL(hit.url).protocol!=='https:')continue
      const link=document.createElement('a')
      link.href=hit.url
      link.target='_blank'
      link.rel='noreferrer'
      const title=document.createElement('strong')
      title.textContent=hit.title+' · '+new URL(hit.url).hostname
      const excerpt=document.createElement('span')
      excerpt.textContent=hit.text
      link.append(title,excerpt)
      list.append(link)
    }
    if(!list.children.length)list.textContent='No matching passages. Try a different term.'
  }catch(error){if(id===searchId)list.textContent=error.message}
}
websiteSearch.onclick=searchWebsites
function display(){
  if(mode==='productivity')return
  if(mode==='websites'){
    searchId++
    const link=document.createElement('a')
    link.href=new URL('Pages/fruit-intelligence.html#Website%20Learning',base)
    link.textContent='Manage website sources →'
    list.replaceChildren(link)
    return
  }
  if(!model){list.textContent='Loading guide…';return}
  const results=input.value.trim()?search(model,input.value):model.docs.filter(doc=>['Fruit Intelligence','AI Training','Quality control','Packing instructions'].includes(doc.title))
  list.replaceChildren()
  if(/productiv|efficien|insight|throughput|output|trend|carton|packed weight/i.test(input.value)){
    const shortcut=document.createElement('button')
    shortcut.textContent='View productivity insights →'
    shortcut.onclick=()=>choose('productivity')
    list.append(shortcut)
  }
  const query=new Set(terms(input.value))
  for(const {title,path,help,labels=[]} of results.slice(0,4)){
    const link=document.createElement('a')
    link.href=new URL(path,base)
    const heading=document.createElement('strong')
    heading.textContent=title+'  →'
    const details=document.createElement('span')
    const matches=labels.filter(label=>terms(label).some(word=>query.has(word))).slice(0,2)
    details.textContent=help+(matches.length?' · '+matches.join(' / '):'')
    link.append(heading,details)
    link.onclick=()=>dialog.close()
    list.append(link)
  }
  if(!list.children.length)list.textContent='No match. Try a module name or task.'
}
async function show(){
  if(dialog.open)return
  dialog.showModal()
  choose(mode)
  if(!input.hidden)input.select()
  try{
    const response=await fetch(new URL('assets/packhouse-guide.json',base),{cache:'no-store'})
    if(!response.ok)throw Error()
    model=await response.json()
    if(!manager)model.docs=model.docs.filter(doc=>!doc.path.includes('fruit-intelligence.html'))
    if(mode==='workflows' && dialog.open)display()
  }catch{
    if(mode==='workflows')description.textContent=model?'Using the last loaded guide.':'Guide unavailable. Close and reopen to retry.'
    if(!model && mode==='workflows')list.replaceChildren()
  }
}
ui.getElementById('launch').onclick=show
ui.getElementById('close').onclick=()=>dialog.close()
input.oninput=display
input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(mode==='websites')searchWebsites();else list.querySelector('button,a')?.click()}}
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();show()}
})
document.body.append(host)
