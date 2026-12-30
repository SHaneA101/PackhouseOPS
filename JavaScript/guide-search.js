const stop = new Set('how what can where find which for the do you my me that with from open add to it i use of is a in we and on by an please show want'.split(' '))
export function terms(text){
  return (text.toLowerCase().replace(/photographs?|images?/g,'photo').match(/[a-z0-9]+/g)||[]).filter(t=>!stop.has(t))
    .map(t=>t.length>4?t.replace(/s$/,''):t)
}
export function search(model,text){
  const query=[...new Set(terms(text))].filter(word=>Object.hasOwn(model.idf,word))
  return model.docs.map(doc=>{
    const matched=query.filter(word=>Object.hasOwn(doc.vector,word))
    const similarity=matched.reduce((sum,word)=>sum+doc.vector[word]*model.idf[word],0)
    return {...doc,score:similarity*Math.sqrt(matched.length)}
  })
    .filter(doc=>doc.score>0).sort((a,b)=>b.score-a.score)
}
