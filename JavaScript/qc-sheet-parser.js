// Group words by their positions rather than the OCR engine's reading order.
// A ruled table may be returned as separate paragraphs for each column.
function rowsFromTsv(tsv) {
  const rows = []
  const words = []
  for (const line of tsv.split(/\r?\n/)) {
    const fields = line.split('\t')
    if (fields[0] !== '5' || !fields[11]?.trim()) continue
    const [left,top,width,height,confidence] = fields.slice(6,11).map(Number)
    words.push({text:fields[11].trim(), x:left+width/2, y:top+height/2, height, confidence})
  }
  for (const word of words.sort((a,b)=>a.y-b.y)) {
    let row = rows.at(-1)
    if (!row || word.y-row[0].y > Math.max(word.height,row[0].height)*0.65) {
      row=[]
      rows.push(row)
    }
    row.push(word)
  }
  return rows.map(row=>row.sort((a,b)=>a.x-b.x))
}

function sheetDate(text) {
  const parts=text.match(/\b(\d{1,4})[.\/-](\d{1,2})[.\/-](\d{2,4})\b/)
  if (!parts) return null
  let [,day,month,year]=parts
  if (day.length===4) [year,day]=[day,year]
  if (year.length===2) year='20'+year
  const iso=[year,month.padStart(2,'0'),day.padStart(2,'0')].join('-')
  const date=new Date(iso+'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null
}

function headers(lines, fallback) {
  const fields={producer:'producer|grower',code:'puc(?: code)?|producer code|code',variety:'variety',
    cultivar:'cultivar',orchard:'orchard|block',receiverNr:'receiver(?: nr| no)?',notes:'notes|comments|condition',
    date:'date(?: received| picked)?',crop:'crop(?: category)?'}
  const keys=Object.keys(fields)
  const pattern=new RegExp('\\b(?:'+keys.map(key=>'('+fields[key]+')').join('|')+')\\b','gi')
  const result={}
  for (const line of lines) {
    const matches=[...line.matchAll(pattern)].filter((match,i)=>
      !i || /^\s*[:#-]/.test(line.slice(match.index+match[0].length)) ||
      !/[:#-]/.test(line.slice(0,match.index)))
    matches.forEach((match,i)=>{
      const key=keys[match.slice(1).findIndex(Boolean)]
      const value=line.slice(match.index+match[0].length,matches[i+1]?.index).replace(/^[\s.:#|-]+|[\s|]+$/g,'')
      if(value && !result[key])result[key]=value
    })
  }
  result.date=sheetDate(result.date||'')
  const fruit=[result.crop,result.cultivar,result.variety].join(' ')
  result.cropCategory=/soft citrus|mandarin|satsuma|clementine/i.test(fruit)?'Soft Citrus'
    : /hard citrus|orange|lemon|grapefruit/i.test(fruit)?'Hard Citrus'
    : /stone fruit|plum|nectarine|peach|apricot/i.test(fruit)?'Stone Fruit':fallback
  delete result.crop
  return result
}

function sizeOf(word,sizes) {
  const token=word.text.toUpperCase().replace(/^[|:]+|[|:]+$/g,'').split('/')[0].trim()
  const size=token==='AAAA'?'4A':token
  return sizes.includes(size)?size:null
}

function columnsFor(rows, start, sizes) {
  const titles=rows[start]
  const brix=titles.find(w=>/brix/i.test(w.text))
  const pressure=titles.find(w=>/press/i.test(w.text))
  if(!brix || !pressure)return null
  for(const index of [start,start+1,start-1]) {
    const row=rows[index]
    if(!row)continue
    const labels=row.filter(w=>sizeOf(w,sizes))
    if(!labels.length || labels.length%2)continue
    const half=labels.length/2
    const left=labels.slice(0,half).map(w=>sizeOf(w,sizes))
    const right=labels.slice(half).map(w=>sizeOf(w,sizes))
    // Never shift readings into another size when a heading is missing.
    if(new Set(left).size!==half || !left.every((name,i)=>right[i]===name))continue
    const columns=labels.map((word,i)=>({
      x:word.x, count:sizeOf(word,sizes), brix:(i<half)===(brix.x<pressure.x)
    }))
    return {columns,first:Math.max(start,index)+1}
  }
  return null
}

export function parseSheet(tsv, fallback, sizeOptions) {
  const rows=rowsFromTsv(tsv)
  const lines=rows.map(row=>row.map(w=>w.text).join(' '))
  const start=lines.findIndex(line=>/brix/i.test(line) && /press/i.test(line))
  const report=headers(lines.slice(0,start<0?lines.length:start),fallback)
  report.model='PACK OS local OCR'
  report.counts=[]
  const table=start<0?null:columnsFor(rows,start,sizeOptions[report.cropCategory])
  if(!table)return report
  const {columns,first}=table
  const counts=new Map()
  const seen=new Set()
  const gap=Math.min(...columns.slice(1).map((col,i)=>col.x-columns[i].x))
  for(const row of rows.slice(first)){
    const marker=row[0]
    const number=marker.text.match(/^#?(10|[1-9])[.)]?$/)
    if(!number || marker.x>=columns[0].x-gap*0.3)continue
    const fruit=Number(number[1])
    if(seen.has(fruit))break
    seen.add(fruit)
    const cells=columns.map(()=>[])
    for(const word of row.slice(1)){
      const index=columns.findIndex(col=>Math.abs(word.x-col.x)<gap*0.49)
      if(index>=0)cells[index].push(word)
    }
    columns.forEach(({count,brix},i)=>{
      if(!cells[i].length)return
      const text=cells[i].map(w=>w.text).join(' ').replace(/,/g,'.').replace(/\s*\/\s*/g,'/')
      if(!/^\d{1,2}(\.\d{1,2})?(\/\d{1,2}(\.\d{1,2})?)?$/.test(text))return
      const values=text.split('/').map(Number)
      if((brix && values.length!==1) || values.some(n=>n>40))return
      if(!counts.has(count))counts.set(count,{
        count,brixReadings:Array(10).fill(null),
        pressureRows:Array.from({length:10},(_,n)=>({fruit:n+1,readings:[]}))
      })
      const item=counts.get(count)
      if(brix)item.brixReadings[fruit-1]=values[0]
      else item.pressureRows[fruit-1].readings=values
    })
  }
  report.counts=[...counts.values()]
  return report
}
