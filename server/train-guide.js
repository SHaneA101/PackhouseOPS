/** Fit a local TF-IDF document classifier to visible controls and curated workflows.
 * No database rows, staff records, file contents or prompts enter this model.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { terms } from '../JavaScript/guide-search.js'

const root=fileURLToPath(new URL('../',import.meta.url))
const workflows=[
  ['index','Operations dashboard','Compare live lines, cup fill, bins tipped, stock on hand and utilization.'],
  ['qc','Quality control','Choose Upload Sheet Image for PACK OS local OCR. Check the header, Brix and pressure readings against the photo before saving.'],
  ['packing-instruction','Packing instructions','Upload Excel or an image. Open its tile, check the packing week and logo, then choose Save Instructions to share it.'],
  ['system','Pallet configuration','Add a half pallet setup using the crop, orchard, run and consignee.'],
  ['degreening','Degreening','Choose a room to track bins, targets, duration and grower.'],
  ['farmerdashboard','Farmers','Look up growers and farm records from Paltrack.'],
  ['reports','Farm communications','Open Farm Chat and select a contact to review messages.'],
  ['line-checks','Line checks','Select the production line and complete the equipment checklist.'],
  ['line-faults','Line faults and photos','Record an equipment fault and attach photos for maintenance.'],
  ['maintenance-history','Maintenance history','Compare downtime and estimated wage costs for line stoppages.'],
  ['packing-material','Packing material','Review stock on hand, packing material usage, wastage, refunds and low stock alerts.'],
  ['carton-waste','Carton waste','Record waste by carton type, section and machine or line.'],
  ['diesel-dashboard','Fuel dashboard','Check diesel and paraffin stock and usage.'],
  ['workforce-absence','Staffing, absence and absenteeism','Record attendance and absences. Review staffing trends and wages.'],
  ['history','Bins and attendance history','Review historical bins tipped and worker or packer attendance.'],
  ['greenline','Greenline production','Review Greenline production and quality distribution.'],
  ['blueline-1','Blueline 1 production','Review output and quality on Blue Line 1.'],
  ['blueline-2','Blueline 2 production','Review output and quality on Blue Line 2.'],
  ['maf-rhoda-sizer-greenline','Greenline sizer','Review maintenance on the Greenline MAF Rhoda sizer.'],
  ['blueline-sizer','Blueline sizer','Review maintenance on the Blueline MAF Rhoda sizer.'],
  ['greenline-infeed','Greenline infeed','Review maintenance for the Greenline infeed.'],
  ['blueline-infeed','Blueline infeed','Review maintenance for the Blueline infeed.'],
  ['file','Line performance','Review packer and line performance.'],
  ['@packer-dashboard','Fruit and pack analysis','Compare daily carton output, packer totals and production efficiency.'],
  ['@packers','Packers','Find the active packer roster.'],
  ['@reports','Production reports','Generate an AI production summary or compare daily production and team performance.'],
  ['@orphea','Orphea monitoring','Review Orphea production activity.'],
  ['@runs','Pack runs','Choose a Paltrack production run to open its packout report and print or save a PDF.'],
  ['fruit-intelligence','Fruit Intelligence','Open PACK OS for plum and citrus defect detection and model management.'],
  ['fruit-intelligence#Dataset Manager','Dataset Manager','Upload TIFF fruit photos (.tif or .tiff) for your plum or citrus project. Select a photo to annotate it.'],
  ['fruit-intelligence#Annotation Studio','Annotation Studio','Use Dataset Manager to select a fruit photo, label defects with boxes or dots, then mark it reviewed.'],
  ['fruit-intelligence#Website Learning','Website Learning','Import a website URL, review its text to train the guide, or add fruit photos to the review queue.'],
  ['fruit-intelligence#AI Training','AI Training','Review at least ten fruit images across multiple captures. Train a model from scratch, select epochs and start local training. Check validation before promotion.'],
  ['fruit-intelligence#Model Registry','Model Registry','Compare registered versions and validation scores. Promote only an independently verified model.'],
  ['fruit-intelligence#Live Inspection','Live Inspection','Choose a fruit project with an active model. Inspect a fruit photo or compare a batch and review the predicted defects.'],
  ['fruit-intelligence#Grading Engine','Grading Engine','Compare quality grades and thresholds, or replay Ruby Sun GlobalScan measurements.'],
  ['fruit-intelligence#AI Sensitivity','AI Sensitivity','Adjust minimum confidence per defect and save the grading rules for this browser.'],
  ['fruit-intelligence#Knowledge Centre','Knowledge Centre','Review defect examples and reference material for training and annotation.']
]
const excluded = new Set(['login.html','register.html','terms.html','privacy.html'])
function sources(dir) {
  return ['Pages','PackerDashboard'].flatMap(folder =>
    readdirSync(resolve(dir,folder),{withFileTypes:true})
      .filter(entry=>entry.isFile() && /^[\w-]+\.html$/i.test(entry.name) && !excluded.has(entry.name))
      .map(entry=>folder+'/'+entry.name)
  ).sort()
}

// Read only static UI strings. Ignore executable code, values and interpolated labels.
export function controls(source) {
  const labels = []
  const html = source.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
  for(const m of html.matchAll(/<(h[1-4]|button|label|legend|summary|th)\b[^>]*>([^{}]{1,220}?)<\/\1>/gi)){
    const label=m[2].replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim()
    if(label.length<=80 && /[a-z]{2}/i.test(label))labels.push(label)
  }
  return [...new Set(labels)]
}

const components = {
  'Website Learning':['WebsiteLearning'],
  'Knowledge Centre':['Knowledge','Protocol'],
  'Live Inspection':['LiveInspection','BatchInspection','CameraViews'],
  'Grading Engine':['Grading','Qualifier'],
  'Annotation Studio':['Suggestions']
}
function componentSources(dir) {
  const folder='fruit-ai/frontend/'
  return ['src',...Object.values(components).flat()].map(name=>folder+name+'.jsx')
    .filter(path=>statSync(resolve(dir,path),{throwIfNoEntry:false})?.isFile())
}

function fruitControls(dir, tab) {
  const read=name=>readFileSync(resolve(dir,'fruit-ai/frontend/'+name+'.jsx'),'utf8')
  const sections=read('src').split(/\{page==='([^']+)'&&/)
  const content=(components[tab]||[]).map(read)
  for(let i=1;i<sections.length;i+=2){
    if(sections[i]===(tab||'Overview'))content.push(sections[i+1])
  }
  return controls(content.join('\n'))
}

export function train(dir=root, files=sources(dir)) {
  const pages = new Map(files.map(path=>[path,readFileSync(resolve(dir,path),'utf8')]))
  const entries = workflows.map(([page,title,help])=>{
    const [file,tab]=page.split('#')
    const path=(file.startsWith('@')?'PackerDashboard/'+file.slice(1):'Pages/'+file)+'.html'
    return {path,tab,title,help}
  }).filter(item=>pages.has(item.path))
  for(const [path,html] of pages) {
    if(entries.some(item=>item.path===path))continue
    const title=html.match(/<title>([^<]{1,100})<\/title>/i)?.[1] || path.split('/').pop().split('.')[0]
    entries.push({path,title,help:'Open '+title+'.'})
  }
  const docs=entries.map(({path,tab,title,help})=>{
    const labels=path==='Pages/fruit-intelligence.html' ? fruitControls(dir,tab) : controls(pages.get(path))
    const aliases={
      'AI Training':'train model scratch retrain',
      'Live Inspection':'inspect detect prediction',
      'Dataset Manager':'plum citrus photos dataset',
      'Quality control':'qc sample sugar',
      'Packing instructions':'xlsx excel tile logo',
      'Staffing, absence and absenteeism':'worker attendance absent'
    }
    const counts=Object.create(null)
    for(const [words,weight] of [[title,6],[help,3],[labels.join(' '),1],[aliases[title]||'',6]]) {
      for(const term of new Set(terms(words))) counts[term]=(counts[term]||0)+weight
    }
    return {path:path+(tab?'#'+encodeURIComponent(tab):''),title,help,labels,counts}
  })
  const idf=Object.create(null)
  for(const doc of docs)for(const word of Object.keys(doc.counts))idf[word]=(idf[word]||0)+1
  for(const term in idf)idf[term]=Number(Math.log((docs.length+1)/idf[term]).toFixed(4))
  for(const doc of docs){
    const weights=Object.entries(doc.counts).map(([word,n])=>[word,n*idf[word]])
    const length=Math.hypot(...weights.map(([,w])=>w))
    doc.vector=Object.fromEntries(weights.map(([word,w])=>[word,Number((w/length).toFixed(5))]))
    delete doc.counts
  }
  return {idf,docs}
}

let cache
export function currentGuide(dir=root) {
  const files=sources(dir)
  const signature=JSON.stringify([dir,...[...files,...componentSources(dir)].map(path=>{
    const {size,mtimeMs}=statSync(resolve(dir,path))
    return [path,size,mtimeMs]
  })])
  if(cache?.signature!==signature)cache={signature,model:train(dir,files)}
  return cache.model
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const model=currentGuide()
  writeFileSync(resolve(root,'assets/packhouse-guide.json'),JSON.stringify(model)+'\n')
  console.log('Trained guide:',model.docs.length,'workflows,',Object.keys(model.idf).length,'terms')
}
