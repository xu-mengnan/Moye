import {pathKey} from './native.js'
import {documentName, parentPath} from './tree-operations.js'

export function localRelative(root,path) {
  if (!root || !path) return ''
  const prefix=root.replaceAll('\\','/').replace(/\/+$/,'')+'/'
  const candidate=path.replaceAll('\\','/')
  if (!pathKey(candidate).startsWith(pathKey(prefix))) return ''
  const relative=candidate.slice(prefix.length)
  return relative.split('/').every(part=>part && !part.startsWith('.')) ? relative : ''
}

function required() {
  return Object.assign(Error('请打开包含这两篇文稿的文件夹，或手动选择目标文件'),{code:'WORKSPACE_REQUIRED'})
}

// The link parser has already decoded the path once. Normalize literal path
// components without treating a second %xx sequence as another separator.
export function workspaceTarget(current, destination) {
  if (!current) throw required()
  const base=parentPath(current)
  const parts=base ? base.split('/') : []
  const path=destination.replaceAll('\\','/')
  if (!path || path.startsWith('/') || /[:\x00-\x1f]/.test(path)) throw required()
  for (const part of path.split('/')) {
    if (!part || part==='.') continue
    if (part==='..') {
      if (!parts.length) throw required()
      parts.pop()
    } else {
      if (part.startsWith('.')) throw required()
      parts.push(part)
    }
  }
  return parts.join('/')
}

export function linkTarget(current, destination) {
  const target=workspaceTarget(current,destination)
  if (!documentName.test(target)) throw Error('该链接不是可打开的 Markdown 或文本文档')
  return target
}

// Persist the directory handle itself, never a copy of the folder's files.
// Browser permission is checked again each time the app starts.
let writes=Promise.resolve()
function handleRecord(value, write) {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('moye-folder-v1',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('workspace')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>{
      const db=req.result
      try {
        const tx=db.transaction('workspace',write?'readwrite':'readonly')
        const store=tx.objectStore('workspace')
        const request=!write ? store.get('last') : value ? store.put(value,'last') : store.delete('last')
        tx.oncomplete=()=>resolve(request.result)
        tx.onabort=()=>reject(tx.error)
      } catch (err) {reject(err)}
      finally {db.close()}
    }
  })
}
export function saveHandle(record) {
  const job=writes.then(()=>handleRecord(record,true))
  writes=job.catch(()=>{})
  return job
}
export async function savedHandle() {
  await writes
  return handleRecord(null,false)
}
