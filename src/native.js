import { decodeDocument, encodeDocument, fileName } from './markdown.js'
import { draft } from './library.js'

const invoke = globalThis.__TAURI__?.core?.invoke
export const desktop = typeof invoke === 'function'
export async function native(command,args={}) {
  try {return await invoke(command,args)}
  catch (e) {throw e instanceof Error ? e : new Error(String(e))}
}

export function pathKey(path) {
  if (!path) return ''
  return /^[A-Z]:[\\/]|^\\\\/i.test(path) ? path.replaceAll('/','\\').toLowerCase() : path
}
export function pendingEdits(doc) {
  return !!doc.path && (doc.loaded ? doc.text!==doc.disk : !!doc.dirty)
}
export function parseNative(data) {
  const file = decodeDocument(new TextEncoder().encode(data.text))
  return {...file,path:data.path,name:data.name,version:data.version,disk:file.text,raw:data.text,loaded:true,dirty:false}
}

export function recentDocuments(docs, paths) {
  // Cached text is only for recovery. Always open clean documents from disk.
  const known = new Map(docs.filter(d=>d.path).map(d=>[pathKey(d.path),d]))
  const list = []
  for (const path of paths) {
    const key=pathKey(path)
    if (!key) continue
    const doc=known.get(key) || {...draft(path.split(/[\\/]/).pop()),path}
    known.set(key,doc)
    if (!list.includes(doc)) list.push(doc)
  }
  for (const d of docs) if (!list.includes(d)) list.push(d)
  docs.splice(0,docs.length,...list)
}

export function relativeImage(url) {
  try {
    const path=decodeURIComponent(url.trim().split(/[?#]/,1)[0]).replaceAll('\\','/')
    if (!path || path.startsWith('/') || /[:\x00-\x1F]/.test(path)) return ''
    return path
  } catch {return ''}
}

// Rendering is synchronous. Resolve local resources lazily and coalesce
// updates. The cache belongs to one document and its base directory only.
export function documentImages(path, refresh, send=native) {
  const cache=new Map(), pending=new Map()
  let disposed=false, timer
  function request(relative) {
    if (disposed || pending.has(relative)) return pending.get(relative)
    const job=send('image',{path,relative}).catch(()=>'').then(data=>{
      pending.delete(relative)
      if (disposed) return
      const before=cache.get(relative) || ''
      cache.set(relative,data)
      if (before!==data) {
        clearTimeout(timer)
        timer=setTimeout(refresh,40)
      }
    })
    pending.set(relative,job)
    return job
  }
  function resolve(url) {
    const relative=relativeImage(url)
    if (!relative || disposed) return ''
    if (!cache.has(relative)) request(relative)
    return cache.get(relative) || ''
  }
  return {
    resolve,
    // Keep failed lookups quiet during rendering. Retry just those on focus,
    // or recheck an explicit list (including stale successes) before export.
    async retry(urls) {
      const paths = urls ? new Set(urls.map(relativeImage).filter(Boolean))
        : [...cache.keys()].filter(key=>!cache.get(key))
      await Promise.all(Array.from(paths,request))
    },
    async ready() {await Promise.all([...pending.values()])},
    dispose() {disposed=true;clearTimeout(timer);cache.clear()}
  }
}

export async function writeNative(doc,as,portable,conflict,send=native) {
  const snapshot=doc.text
  // Retain even mixed line endings and literal sample-like URLs in existing files.
  const text=doc.raw!=null && snapshot===doc.disk ? doc.raw :
    (doc.path && !doc.artwork ? encodeDocument(doc) : await portable(encodeDocument(doc)))
  const args={path:doc.path||null,version:doc.version||null,name:fileName(doc.name),text,asNew:as||!doc.path}
  let result
  try {result=await send('save_doc',args)}
  catch(err) {
    if (err.message!=='CONFLICT') throw err
    if (!await conflict()) return null
    result=await send('save_doc',{...args,asNew:true})
  }
  if (!result) return null
  return {path:result.path,name:result.name,version:result.version,disk:snapshot,raw:text,
    artwork:!!(doc.artwork || (!doc.path && snapshot.includes('](moye://mountains)'))),loaded:true,dirty:doc.text!==snapshot}
}
