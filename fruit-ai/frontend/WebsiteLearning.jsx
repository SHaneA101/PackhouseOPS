import React,{useEffect,useState} from 'react';
import {BookOpen,ExternalLink,Globe,ImagePlus,Search,Trash2} from 'lucide-react';
import {api,request} from './packhouse.jsx';
import './website.css';

const empty={url:'',title:'',text:'',images:[]};
const post=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const message=err=>err.message||'Please try again.';

export default function WebsiteLearning({fruit,refresh,openDataset}){
  const [sources,setSources]=useState([]);
  const [url,setUrl]=useState('');
  const [draft,setDraft]=useState(null);
  const [photo,setPhoto]=useState('');
  const [preview,setPreview]=useState('');
  const [task,setTask]=useState('');
  const [operation,setOperation]=useState('');
  const [feedback,setFeedback]=useState('');
  const [error,setError]=useState('');
  const [query,setQuery]=useState('');
  const [hits,setHits]=useState(null);
  const [added,setAdded]=useState('');
  const loading=!!task;

  async function reload(){
    setSources(await api('/api/learning'));
  }
  useEffect(()=>{reload().catch(e=>setError(message(e)))},[]);
  useEffect(()=>()=>{if(preview) URL.revokeObjectURL(preview)},[preview]);
  async function run(name,work){
    if(loading)return;
    setTask(name);setOperation(name);setFeedback('');setError('');
    try{await work()}catch(e){setError(message(e))}finally{setTask('')}
  }
  function selectPhoto(src){
    setPhoto(src);setPreview('');setAdded('');setError('');setFeedback('');
  }
  function edit(page){
    setUrl(page.url);setDraft(page);selectPhoto('');
    setError('');setFeedback('');
  }
  function read(){
    run('Reading website',async()=>{
      const page=await api('/api/learning/preview',post({url:url.trim()}));
      const previous=sources.find(s=>s.url===page.url);
      edit({...page,revision:previous?.revision});
      setFeedback(previous?'Review this version before replacing the saved text.':'Preview only. Edit the excerpt before training.');
    });
  }
  function train(){
    run('Training guide',async()=>{
      const {url,title,text,revision}=draft;
      const result=await api('/api/learning/train',post({url,title,text,revision}));
      const pages=await api('/api/learning');
      setSources(pages);setHits(null);
      const saved=pages.find(s=>s.url===result.url);
      setDraft({...draft,...saved,truncated:false});setUrl(result.url);
      setFeedback('Guide trained on '+result.passages+' passages. Test a search below or in PACK OS Guide.');
    });
  }
  function remove(item){
    if(!confirm('Remove “'+item.title+'” from guide searches? Imported dataset photos will stay.'))return;
    run('Updating guide',async()=>{
      await api('/api/learning/remove',post(item));
      if(item.url===draft?.url)edit(empty);
      await reload();setHits(null);
      setFeedback('Source removed and guide updated.');
    });
  }
  function showPhoto(){
    run('Reading photo',async()=>{
      const response=await request('/api/learning/photo',post({url:photo.trim()}));
      setPreview(URL.createObjectURL(await response.blob()));
    });
  }
  function sendPhoto(){
    run('Adding photo',async()=>{
      const body=new FormData();
      const name=photo.split('?')[0].split('/').pop().replace(/[^a-z0-9_-]/gi,'-').slice(0,90);
      body.append('file',await (await fetch(preview)).blob(),(name||'web-photo')+'.jpg');
      body.append('source',draft.url);
      body.append('photo',photo.trim());
      await api('/api/images?fruit='+fruit,{method:'POST',body});
      setAdded(fruit);
      setFeedback('Added to '+fruit+' · Needs review. Label the photo before marking it reviewed.');
      refresh();
    });
  }
  function test(e){
    e.preventDefault();
    run('Searching',async()=>setHits(await api('/api/learning/search',post({query}))));
  }
  const status=(task||feedback||error)?<div className={'web-status'+(error?' failed':'')} role="status">{task?task+'…':error||feedback}</div>:null;
  const photoTask=operation==='Reading photo'||operation==='Adding photo';
  return <div className="web-learn">
    <div className="web-stack">
      <section className="panel">
        <h3><Globe size={18}/> Import a page</h3>
        <p>Use public HTTPS pages you have permission to reuse. Only the page you enter is read.</p>
        <label>Website address<input type="url" placeholder="https://…" value={url} maxLength={2048} disabled={loading} onChange={e=>{setUrl(e.target.value);setError('');setFeedback('')}} onKeyDown={e=>{if(e.key==='Enter'&&url.trim())read()}}/></label>
        <div className="web-row">
          <button className="primary" onClick={read} disabled={loading||!url.trim()}>Preview page</button>
          <button className="secondary" disabled={loading||!url.trim()} onClick={()=>edit({...empty,url:url.trim(),...sources.find(s=>s.url===url.trim())})}>Paste text or photo link</button>
        </div>
        <button className="web-example" disabled={loading} onClick={()=>setUrl('https://app.hortgro-science.co.za/decay-type/plum/grey-mould-rot/')}>Use example URL · Hortgro Science plum guide</button>
        <small>For PDFs and pages that need a login, enter the public source link and paste an approved excerpt.</small>
        {!photoTask&&operation!=='Training guide'&&operation!=='Searching'&&status}
      </section>
      {draft?.url&&<><section className="panel">
        <h3><BookOpen size={18}/> Review website text</h3>
        <p>{draft.url}</p>
        {draft.truncated&&<p>Only the first 30,000 characters are shown. Keep the relevant passages.</p>}
        <label>Source title<input disabled={loading} maxLength={150} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
        <label>Text for PACK OS Guide<textarea rows="9" maxLength={30000} disabled={loading} value={draft.text} placeholder="Paste the text you want the guide to remember." onChange={e=>setDraft({...draft,text:e.target.value})}/></label>
        <div className="web-row">
          <button className="primary" disabled={loading||!draft.title.trim()||!draft.text.trim()} onClick={train}>{draft.revision?'Update and retrain guide':'Train guide'}</button>
          <small>{draft.text.length.toLocaleString()} characters</small>
        </div>
        {operation==='Training guide'&&status}
        <small>Reviewed text is shared with managers across projects. It does not change the fruit detector.</small>
      </section>
      <section className="panel">
        <h3><ImagePlus size={18}/> Fruit photos</h3>
        <p>Choose a photo or paste its direct HTTPS link. Preview it before adding it to the {fruit} project.</p>
        {!!draft.images?.length&&<label>Photos found on page<select disabled={loading} value={photo} onChange={e=>selectPhoto(e.target.value)}>
          <option value="">Select one of {draft.images.length} photos</option>
          {draft.images.map((item,i)=><option key={item.url} value={item.url}>{i+1}. {item.alt||item.url.split('/').pop().slice(0,65)}</option>)}
        </select></label>}
        <label>Photo address<input type="url" disabled={loading} value={photo} maxLength={2048} onChange={e=>selectPhoto(e.target.value)} placeholder="https://…/fruit.jpg"/></label>
        {preview&&<img className="web-photo" alt="Selected fruit for review" src={preview}/>}
        <div className="web-row">
          <button className="secondary" disabled={loading||!photo.trim()} onClick={showPhoto}>Preview photo</button>
          {preview&&added!==fruit&&<button className="primary" disabled={loading} onClick={sendPhoto}>Add to {fruit} review queue</button>}
          {added===fruit&&<button className="primary" onClick={openDataset}>Open Dataset Manager</button>}
        </div>
        {photoTask&&status}
        <small>Photos stay unreviewed until you annotate and approve them in Annotation Studio. Use AI Training to train a new detector.</small>
      </section></>}
    </div>
    <div className="web-stack">
      <section className="panel">
        <h3><Search size={18}/> Test the guide</h3>
        <form onSubmit={test}>
          <label>Search approved passages<input value={query} maxLength={300} onChange={e=>{setQuery(e.target.value);setHits(null)}} placeholder="e.g. signs of sunburn"/></label>
          <button className="secondary" disabled={loading||!query.trim()}>Search sources</button>
        </form>
        {operation==='Searching'&&status}
        {hits?.length===0&&<p>No matching passage. Try another term or add a source.</p>}
        {hits?.map(hit=><article key={hit.url}><a href={hit.url} target="_blank" rel="noreferrer">{hit.title} <ExternalLink size={12}/></a><p>{hit.text}</p></article>)}
      </section>
      <section className="panel">
        <h3>Saved sources · {sources.length}</h3>
        {!sources.length&&<p>After you train the guide, your reviewed pages will appear here.</p>}
        {sources.map(item=><article key={item.url}>
          <a href={item.url} target="_blank" rel="noreferrer">{item.title} <ExternalLink size={12}/></a>
          <small>{new URL(item.url).hostname} · {new Date(item.revision).toLocaleDateString()}</small>
          <div className="web-row">
            <button className="secondary" disabled={loading} onClick={()=>edit(item)}>Edit</button>
            <button className="secondary" disabled={loading} onClick={()=>remove(item)}><Trash2 size={14}/> Remove</button>
          </div>
        </article>)}
      </section>
    </div>
  </div>;
}

