import { samples } from './sample.js'

export const uid = () => crypto.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2)
export const draft = (name,text='') => ({id:uid(),name,text,edited:Date.now(),rev:0})
export function preferences(key, fallback) {
  try { return JSON.parse(localStorage.getItem('moye-v1:' + key)) ?? fallback }
  catch { return fallback }
}
export function remember(key, value) {
  try { localStorage.setItem('moye-v1:' + key, JSON.stringify(value)) } catch {}
}

const dbName = 'moye-library-v1'
const localKey = dbName + '/draft/'
function openDatabase() {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open(dbName,1)
    req.onupgradeneeded = () => req.result.createObjectStore('docs',{keyPath:'id'})
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
}
function transact(db, operation) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction('docs','readwrite')
    let result
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(tx.error)
    operation(tx.objectStore('docs'), value => {result = value})
  })
}

// Serialize changes for one draft, never overwrite a newer revision in another window.
export async function library(onConflict, onState) {
  const db = await openDatabase().catch(() => null)
  const pending = new Map(), timers = new Map(), errors = new Set()
  let docs = []
  if (db) {
    docs = await transact(db,(store, done) => {
      const all = store.getAll()
      all.onsuccess = () => done(all.result)
    })
  } else {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(localKey)) docs.push(JSON.parse(localStorage.getItem(key)))
      }
    } catch {}
  }
  const initial = !docs.length
  if (initial) docs = samples.map(([name, text], i) => ({...draft(name,text), id:'sample-' + i, edited:Date.now()-i*100}))
  docs.sort((a,b) => b.edited-a.edited)

  function persist(doc, remove) {
    function update(old, save, erase) {
      const stale = (old?.rev ?? 0) !== doc.rev
      if (remove) {
        if (stale) throw Error('草稿已在另一窗口中更改，请刷新后再移除')
        erase(doc.id)
        return null
      }
      const {name, id, text, rev, edited, eol, bom} = doc
      const row = {id, name, text, rev:rev+1, edited, eol, bom, imageBase:doc.imageBase, artwork:doc.artwork,
        photoRefs:doc.photoRefs, changedDraft:doc.handle ? text!==doc.disk : doc.changedDraft, relativePath:doc.relativePath}
      if (doc.handle && text!==doc.disk && doc.disk!=null) row.disk=doc.disk
      if (doc.path) {
        const dirty = doc.loaded ? text!==doc.disk : !!doc.dirty
        Object.assign(row,{path:doc.path, version:doc.version, dirty})
        if (!dirty) row.text = ''
      }
      if (stale) {
        if (old?.text === row.text && old?.name === name && old?.path===row.path && old?.version===row.version) return old
        delete row.path
        delete row.version
        row.changedDraft=true
        row.text=text
        row.id = uid()
        row.name = name.replace(/(\.[^.]+)$/, '（冲突副本）$1')
        row.rev = 1
      }
      save(row)
      return row
    }
    if (!db) {
      return update(JSON.parse(localStorage.getItem(localKey + doc.id)),
        row => localStorage.setItem(localKey + row.id, JSON.stringify(row)),
        id => localStorage.removeItem(localKey + id))
    }
    return transact(db, (store, done) => {
      const req = store.get(doc.id)
      req.onsuccess = () => {
        try { done(update(req.result, row => store.put(row), id => store.delete(id))) }
        catch (err) { done(err) }
      }
    })
  }
  function flush(doc, remove=false) {
    clearTimeout(timers.get(doc))
    timers.delete(doc)
    const job = (pending.get(doc) || Promise.resolve()).then(async () => {
      const saved = await persist(doc, remove)
      if (saved instanceof Error) throw saved
      if (saved && saved.id !== doc.id) {
        doc.id = saved.id
        doc.name = saved.name
        onConflict(doc)
      }
      if (saved) doc.rev = saved.rev
      errors.delete(doc)
      return true
    }).catch(error => {
      errors.add(doc)
      console.warn('无法写入本地草稿',error)
      return false
    }).finally(() => {
      if (pending.get(doc) === job) pending.delete(doc)
      onState()
    })
    pending.set(doc,job)
    onState()
    return job
  }
  function schedule(doc) {
    doc.edited = Date.now()
    clearTimeout(timers.get(doc))
    timers.set(doc, setTimeout(() => flush(doc), 350))
    onState()
  }
  async function flushAll() {
    for (const d of timers.keys()) flush(d)
    await Promise.all([...pending.values()])
  }
  // An import creates independent drafts. Publish them to the UI only after
  // the whole batch has been stored. add() cannot replace an existing key.
  async function restore(batch) {
    const rows=batch.map(({id,name,text,edited,eol,bom})=>({id,name,text,edited,eol,bom,changedDraft:true,rev:1}))
    if (db) {
      await transact(db,store=>{for (const row of rows) store.add(row)})
    } else {
      const added=[]
      try {
        for (const row of rows) {
          const key=localKey+row.id
          if (localStorage.getItem(key)!==null) throw Error('草稿编号重复')
          localStorage.setItem(key,JSON.stringify(row))
          added.push(key)
        }
      } catch (err) {
        for (const key of added) localStorage.removeItem(key)
        throw err
      }
    }
    docs.unshift(...rows)
    return rows
  }
  const state = doc => errors.has(doc) ? 'error' : timers.has(doc) || pending.has(doc) ? 'saving' : 'ok'
  if (initial) await Promise.all(docs.map(d => flush(d)))
  return { docs, schedule, flush, flushAll, restore, state, atRisk:() => errors.size + pending.size + timers.size > 0 }
}
