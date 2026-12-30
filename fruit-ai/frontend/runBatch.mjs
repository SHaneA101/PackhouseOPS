import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {predictPhoto} from './batchPredict.mjs';

const fruit=process.argv[2]||'plum';
const api=async(path,options={})=>{
 const res=await fetch('http://127.0.0.1:8001'+path,{...options,signal:AbortSignal.timeout(90000)});
 if(!res.ok)throw Error((await res.text()).slice(0,250));
 return res.json();
};
const model=(await api('/api/models')).find(m=>m.fruit===fruit&&m.promoted);
if(!model)throw Error('No active model');
const photos=await api('/api/images?fruit='+fruit);
const backend=fileURLToPath(new URL('../backend/',import.meta.url));
const snapshot=JSON.parse(execFileSync('python',['batch_snapshot.py',fruit,model.version],{cwd:backend,maxBuffer:10000000}));
const known=new Set(photos.filter(p=>snapshot[p.id]?.split).map(p=>p.capture));
const run={fruit,model,started:new Date().toISOString(),total:photos.length,rows:[]};
const folder=backend+'data/batches/';
fs.mkdirSync(folder,{recursive:true});
const target=folder+fruit+'.json';
function publish(){
 fs.writeFileSync(target+'.tmp',JSON.stringify(run));
 fs.renameSync(target+'.tmp',target);
 console.log(run.rows.length,run.rows.filter(r=>r.error).length);
}
for(const photo of photos){
 const old=snapshot[photo.id];
 if(!old||old.filename!==photo.filename)throw Error('Library changed');
 const row={...photo,reviewed:!!old.reviewed,marks:old.marks,split:old.split,seen:known.has(photo.capture)};
 for(let attempt=0;attempt<2;attempt++){
  try{Object.assign(row,await predictPhoto(api,photo,model));break}
  catch(e){if(attempt)row.error=e.message}
 }
 run.rows.push(row);
 if(run.rows.length%50===0)publish();
}
run.finished=new Date().toISOString();
publish();
