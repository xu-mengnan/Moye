import {needsSave} from './history.js'
import {fileName} from './markdown.js'
import {draft} from './library.js'

const maxCount=1000
export const maxBytes=64*1024*1024
const tooLarge='备份超过 64 MiB，请分批选择草稿'
const invalid='无法识别此备份，请选择墨页导出的完整 .moye.json 文件'

// Clean native records deliberately store no text. Never export that empty
// placeholder as if it were a real file, or traverse the user's filesystem.
export function backupCandidates(docs) {
  return docs.filter(doc=>{
    if (doc.path || doc.handle) return needsSave(doc)
    if (doc.changedDraft) return true
    return !!doc.text && !/^sample-\d+$/.test(doc.id)
  })
}
function record(doc) {
  if (typeof doc?.name!=='string' || !doc.name.trim() || doc.name.length>1024 ||
      typeof doc.text!=='string' || /[\0\r\uD800-\uDFFF]/u.test(doc.text) || /[\uD800-\uDFFF]/u.test(doc.name) ||
      !['\n','\r\n','\r'].includes(doc.eol) || typeof doc.bom!=='boolean' ||
      !Number.isSafeInteger(doc.edited) || doc.edited<0 || doc.edited>8640000000000000)
    throw Error(invalid)
  // Only whitelist plain content and formatting. In particular, never trust
  // an imported id, path, file binding, image base, or disk revision.
  return {name:fileName(doc.name),text:doc.text,edited:doc.edited,eol:doc.eol,bom:doc.bom}
}
export function encodeBackup(docs) {
  if (!docs.length || docs.length>maxCount) throw Error('每次请选择 1 至 1,000 篇草稿')
  let units=0
  const documents=docs.map(({name,text,edited,eol,bom})=>{
    units+=text.length
    if (units>maxBytes) throw Error(tooLarge)
    return record({name,text,edited:edited??Date.now(),eol:eol||'\n',bom:!!bom})
  })
  const data=JSON.stringify({format:'moye-drafts',version:1,created:new Date().toISOString(),documents})
  if (new Blob([data]).size>maxBytes) throw Error(tooLarge)
  return data
}
export async function decodeBackup(file) {
  if (file.size>maxBytes) throw Error('此备份超过 64 MiB')
  let data
  try {
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
    data=JSON.parse(text)
  } catch {throw Error(invalid)}
  if (data?.format!=='moye-drafts' || data.version!==1 || !Array.isArray(data.documents) ||
      !data.documents.length || data.documents.length>maxCount) throw Error(invalid)
  return data.documents.map(record)
}

export function restoredDrafts(records,docs) {
  const names=new Set(docs.map(doc=>doc.name.toLowerCase()))
  return records.map(row=>{
    const {name,text,eol,bom,edited}=record(row)
    const dot=name.lastIndexOf('.')
    let target=name, n=1
    while (names.has(target.toLowerCase())) {
      target=name.slice(0,dot)+'（恢复'+(n===1?'':' '+n)+'）'+name.slice(dot)
      n++
    }
    names.add(target.toLowerCase())
    return {...draft(target,text),edited,eol,bom,changedDraft:true}
  })
}
