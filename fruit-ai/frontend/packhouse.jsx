import React,{useEffect,useRef,useState} from 'react';

export async function request(path, options={}) {
  const client=await window.packhouseSupabaseReady;
  const {data,error}=await client.auth.getSession();
  if(error||!data.session) throw new Error('Sign in to the Packhouse dashboard first.');
  const headers=new Headers(options.headers);
  headers.set('Authorization','Bearer '+data.session.access_token);
  const response=await fetch('/api/fruit-ai'+path,{...options,headers});
  if(!response.ok){
    const reason=await response.json().catch(()=>({}));
    throw new Error(typeof reason.detail==='string'?reason.detail:'Fruit Intelligence request failed ('+response.status+').');
  }
  return response;
}

export async function api(path,options){
  return (await request(path,options)).json();
}

// Keep Supabase credentials out of image URLs. Release each preview on unmount.
export function Photo({src,...props}){
  const ref=useRef(null);
  const [url,setUrl]=useState();
  useEffect(()=>{
    const controller=new AbortController();
    let blobUrl;
    setUrl(undefined);
    const observer=new IntersectionObserver(async entries=>{
      if(!entries.some(e=>e.isIntersecting))return;
      observer.disconnect();
      try{
        const response=await request(src,{signal:controller.signal});
        const blob=await response.blob();
        if(controller.signal.aborted)return;
        blobUrl=URL.createObjectURL(blob);
        setUrl(blobUrl);
      }catch(err){if(!controller.signal.aborted)console.warn(err.message)}
    },{rootMargin:'200px'});
    observer.observe(ref.current);
    return ()=>{controller.abort();observer.disconnect();if(blobUrl)URL.revokeObjectURL(blobUrl)};
  },[src]);
  return <img ref={ref} {...props} src={url}/>;
}

export function OpenPhoto({src,children}){
  return <button className="secondary" onClick={async()=>{
    const tab=window.open('about:blank','_blank');
    if(!tab)return;
    tab.opener=null;
    try{
      const url=URL.createObjectURL(await (await request(src)).blob());
      tab.location.replace(url);
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch(error){tab.close();alert(error.message)}
  }}>{children}</button>;
}
