import { productivity } from './productivity-metrics.js'

const format = (n,digits=0) => n.toLocaleString('en-ZA',{maximumFractionDigits:digits})
function element(tag,text,className) {
  const node=document.createElement(tag)
  if(text != null)node.textContent=text
  if(className)node.className=className
  return node
}

// Older servers expose the dashboard feed but lack the aggregate insights route.
async function dashboardInsights(client) {
  const [access, restricted] = await Promise.all([
    client.rpc('has_permission', {required_module:'dashboard', required_action:'view'}),
    client.rpc('has_role', {required_role:'maintenance_reports'})
  ])
  if(access.error || restricted.error)throw Error('Could not verify dashboard access. Try again.')
  if(access.data!==true || restricted.data!==false)throw Error('Dashboard access required.')

  const response=await fetch('/api/packer-dashboard/performance',{cache:'no-store'})
  if(!response.ok || !response.headers.get('content-type')?.includes('application/json')){
    throw Error('Dashboard production history is unavailable. Check the Paltrack connection and retry.')
  }
  const {daily,from,to,fetchedAt,orpheaUnavailableLines}=await response.json()
  return productivity({daily,from,to,fetchedAt,orpheaUnavailableLines})
}

export async function fetchProductivity() {
  const client=await window.packhouseSupabaseReady
  const session=(await client?.auth.getSession())?.data?.session
  if(!session)throw Error('Sign in to view productivity.')
  if(window.packhouseApiBase===undefined)await import('./api-config.js')
  const response=await fetch('/api/packer-dashboard/productivity',{
    cache:'no-store', headers:{Authorization:'Bearer '+session.access_token}
  })
  if(response.status===404)return dashboardInsights(client)
  if(!response.headers.get('content-type')?.includes('application/json'))throw Error('Connect to the updated packhouse server for productivity insights.')
  const data=await response.json()
  if(!response.ok)throw Error(data.error || 'Could not read production history.')
  return data
}

export function renderProductivity(list,data,base) {
  list.replaceChildren()
  const link=(path,label)=>{
    const target=element('a',label+' →')
    target.href=new URL(path,base)
    list.append(target)
  }
  if(!data.date){
    list.append(element('p','No recorded output from '+data.from+' through yesterday. Check production records and the Paltrack feed.'))
    link('PackerDashboard/runs.html','Check pack runs')
    return
  }
  list.append(element('h3','Latest packing day · '+data.date))
  const cards=element('div',null,'readings')
  for(const [label,metric,unit,digits] of [
    ['Cartons',data.cartons,'',0],['Packed weight',data.weight,' kg',0],
    ['Weight per carton',data.kgPerCarton,' kg',2],['Packed / sized',data.ratio,'%',1]
  ]){
    if(!metric)continue
    const card=element('div')
    card.append(element('small',label),element('strong',format(metric.value,digits)+unit))
    if(metric.typical!=null){
      const delta=metric.change==null?'':(metric.change>0?'+':'')+format(metric.change,1)+'% · '
      card.append(element('span',delta+'Median '+format(metric.typical,digits)+unit))
    }
    cards.append(card)
  }
  list.append(cards)
  const points=data.trend
  const max=Math.max(1,...points.map(day=>day.cartons))
  const chart=element('div',null,'bars')
  for(const day of points){
    const bar=element('div')
    const fill=element('i')
    fill.style.height=(day.cartons/max*48)+'px'
    bar.append(element('small',format(day.cartons)),fill,element('small',day.date.slice(5)))
    bar.title=day.date+' · '+day.cartons+' cartons'
    chart.append(bar)
  }
  list.append(element('h3','Cartons by packing day'),chart)
  const notes=[]
  if(data.samples<5)notes.push('Learning the baseline. Comparisons start after five earlier packing days.')
  else {
    const {change,unusual}=data.cartons
    if(change!=null){
      const comparison=change===0?'matched':('was '+format(Math.abs(change),1)+'% '+(change<0?'below':'above'))
      notes.push('Carton output '+comparison+' the median of '+data.samples+' earlier packing days.')
    }
    if(unusual || data.weight.unusual)notes.push('Output was outside its usual range. Compare shift length, fruit supply and downtime before drawing conclusions.')
    if(data.kgPerCarton?.unusual || data.cartons.change*data.weight.change<0)notes.push('Check the carton mix. A change in average pack weight can move carton counts and kilograms in different directions.')
  }
  if(!data.cartons.value || !data.weight.value)notes.push('Cartons or weight is zero. Check for incomplete transaction data.')
  if(data.unavailable.length)notes.push('Weight ratio withheld. Missing Orphea data for '+data.unavailable.join(', ')+'.')
  else if(!data.ratio)notes.push('No sized weight for this day. Check Orphea readings.')
  else if(data.ratio.value>100 || data.ratio.unusual)notes.push('Check sizing and packing dates against the same lots. Fruit can be packed on a different day.')
  const summary=element('div',null,'observations')
  for(const text of notes)summary.append(element('p',text))
  list.append(summary)
  list.append(element('small','Paltrack + Orphea · From '+data.from+', excluding today ('+data.today+'). '+data.skipped+' days without usable output excluded. Each median needs five valid earlier days. Daily totals do not adjust for hours worked.'))
  link('PackerDashboard/runs.html','Compare pack runs')
  link('Pages/maintenance-history.html','Review downtime')
}
