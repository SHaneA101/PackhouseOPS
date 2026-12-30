import Tesseract from '../assets/qc-ocr/tesseract.esm.min.js'
import {parseSheet} from './qc-sheet-parser.js'

const assets=new URL('../assets/qc-ocr/',import.meta.url)

// Remove long ruled lines from the OCR input only. Preserve the photo for review.
async function prepareSheet(url) {
  const image=new Image()
  image.src=url
  await image.decode()
  const canvas=document.createElement('canvas')
  const scale=Math.min(2,Math.max(1,1400/Math.max(image.width,image.height)))
  const width=canvas.width=Math.round(image.width*scale)
  const height=canvas.height=Math.round(image.height*scale)
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(image,0,0,width,height)
  const pixels=ctx.getImageData(0,0,width,height)
  const rgba=pixels.data
  const ink=new Uint8Array(width*height)
  for(let i=0;i<ink.length;i++){
    ink[i]=(rgba[4*i]+2*rgba[4*i+1]+rgba[4*i+2])<640
  }
  function clearRules(lines,length,step,stride) {
    for(let i=0;i<lines;i++){
      let run=0
      for(let j=0;j<=length;j++){
        const pos=i*stride+j*step
        if(j<length && ink[pos]){run++;continue}
        if(run>Math.max(60,length*0.12)){
          for(let k=1;k<=run;k++){
            const offset=4*(pos-k*step)
            rgba[offset]=rgba[offset+1]=rgba[offset+2]=255
          }
        }
        run=0
      }
    }
  }
  clearRules(height,width,1,width)
  clearRules(width,height,width,1)
  ctx.putImageData(pixels,0,0)
  return canvas
}

export async function readSheet(url,crop,sizes) {
  let worker
  let timer
  const timeout=new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(new Error('PACK OS sheet reader timed out.')),90000)
  })
  try{
    const canvas=await prepareSheet(url)
    const startup=Tesseract.createWorker('eng',1,{
      workerPath:new URL('worker.min.js',assets).href,
      corePath:new URL('tesseract-core-lstm.wasm.js',assets).href,
      langPath:assets.href.slice(0,-1),
      workerBlobURL:false,
      errorHandler:()=>{}
    })
    worker=await Promise.race([startup,timeout]).catch(error=>{
      startup.then(late=>late.terminate(),()=>{})
      throw error
    })
    const scan=async()=>{
      await worker.setParameters({tessedit_pageseg_mode:'6'})
      const {data}=await worker.recognize(canvas,{}, {tsv:true})
      return parseSheet(data.tsv,crop,sizes)
    }
    return await Promise.race([scan(),timeout])
  }finally{
    clearTimeout(timer)
    await worker?.terminate()
  }
}
