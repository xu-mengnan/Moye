// Recovery drafts are independent of the optional, bounded version archive.
const cap = 100 * 1024 * 1024
const perDocument = 20
export function toPrune(newestFirst, maxBytes=cap, maxPerDoc=perDocument) {
  const counts=new Map(), remove=[]
  let bytes=0
  for (const row of newestFirst) {
    const n=counts.get(row.doc) || 0
    if (n>=maxPerDoc || bytes+row.size>maxBytes) remove.push(row.key)
    else { bytes+=row.size; counts.set(row.doc,n+1) }
  }
  return remove
}
function open() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('moye-versions',1)
    req.onupgradeneeded=()=>{
      const db=req.result
      db.createObjectStore('versions',{keyPath:'key',autoIncrement:true}).createIndex('doc','doc')
      db.createObjectStore('texts')
    }
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
export function versionArchive() {
  let connection
  async function run(work) {
    const db=await (connection ||= open())
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(['versions','texts'],'readwrite')
      const meta=tx.objectStore('versions'), texts=tx.objectStore('texts')
      let result
      tx.oncomplete=()=>resolve(result)
      tx.onabort=()=>reject(tx.error || Error('无法访问历史版本'))
      work(meta,texts,value=>{result=value})
    })
  }
  async function add(doc,text,reason) {
    if (typeof text!=='string') return
    const id=doc.id, refs=doc.photoRefs, size=new Blob([text]).size
    if (size>cap) throw Error('单个版本超过 100 MiB')
    return run((meta,texts)=>{
      const previous=meta.index('doc').openCursor(IDBKeyRange.only(id),'prev')
      function append() {
        const request=meta.add({doc:id,time:Date.now(),size,reason})
        request.onsuccess=()=>{
          texts.put({text,refs},request.result)
          const all=meta.getAll()
          all.onsuccess=()=>{
            for(const key of toPrune(all.result.reverse())) {meta.delete(key);texts.delete(key)}
          }
        }
      }
      previous.onsuccess=()=>{
        if (!previous.result) return append()
        const old=texts.get(previous.result.primaryKey)
        old.onsuccess=()=>{if(old.result?.text!==text) append()}
      }
    })
  }
  function list(id) {
    return run((meta,texts,done)=>{
      const rows=meta.index('doc').getAll(id)
      rows.onsuccess=()=>done(rows.result.reverse())
    })
  }
  function read(key) {
    return run((meta,texts,done)=>{
      const req=texts.get(key)
      req.onsuccess=()=>done(req.result)
    })
  }
  function clear(id) {
    return run((meta,texts)=>{
      if (id==null) {meta.clear();texts.clear();return}
      const keys=meta.index('doc').getAllKeys(id)
      keys.onsuccess=()=>{for (const key of keys.result) {meta.delete(key);texts.delete(key)}}
    })
  }
  return {add,list,read,clear}
}

export function needsSave(doc) {
  if (doc.path) return doc.loaded ? doc.disk!==doc.text : !!doc.dirty
  if (doc.handle) return doc.disk!==doc.text
  return !!doc.changedDraft && !!doc.text
}
