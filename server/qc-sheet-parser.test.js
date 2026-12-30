import test from 'node:test'
import assert from 'node:assert/strict'
import {parseSheet} from '../JavaScript/qc-sheet-parser.js'

const sizes={'Stone Fruit':['C','B','A','AA','AAA','4A'],'Hard Citrus':['56','64']}
function scan(rows){
  const tsv=rows.flatMap((row,y)=>row.map((text,x)=>
    [5,1,1,1,y,x,x*150,y*50,60,24,95,text].join('\t'))).join('\n')
  return parseSheet(tsv,'Stone Fruit',sizes)
}

test('local OCR maps labels, skips invalid numbers and preserves missing fruit rows',()=>{
  const result=scan([
    ['Producer: Orchard Farm','PUC: 0043','Date: 29/12/26'],
    ['Variety: Fortune','Orchard: G1','Receiver nr: 7'],
    ['Fruit','Brix','','Pressure'],
    ['','C / S','AAAA','C','4A'],
    ['1','12,6','','5.1 / 6,2','/'],
    ['3','140','14.8','41/8','7/6'],
    ['10','12.3','','6','']
  ])
  assert.equal(result.producer,'Orchard Farm')
  assert.equal(result.date,'2026-12-29')
  assert.equal(result.code,'0043')
  assert.equal(result.orchard,'G1')
  assert.equal(result.receiverNr,'7')
  assert.deepEqual(result.counts.map(c=>c.count),['C','4A'])
  const [c,a]=result.counts
  assert.deepEqual(c.brixReadings,[12.6,null,null,null,null,null,null,null,null,12.3])
  assert.deepEqual(c.pressureRows[0].readings,[5.1,6.2])
  assert.deepEqual(c.pressureRows[2].readings,[])
  assert.equal(a.brixReadings[2],14.8)
  assert.deepEqual(a.pressureRows[2].readings,[7,6])
})

test('citrus columns and reversed group order are recognised',()=>{
  const result=scan([['Cultivar: Oranges'],['','Pressure','','Brix'],['Fruit','56','64','56','64'],['1','5/6','7/8','10.2','12']])
  assert.equal(result.cropCategory,'Hard Citrus')
  assert.equal(result.counts[1].brixReadings[0],12)
  assert.deepEqual(result.counts[0].pressureRows[0].readings,[5,6])
})

test('ambiguous columns and impossible dates are left for manual review',()=>{
  const result=scan([['Date: 31/02/26'],['','Brix','','Pressure'],['Fruit','A','AA','A'],['1','10','11','6/7']])
  assert.equal(result.date,null)
  assert.deepEqual(result.counts,[])
})
