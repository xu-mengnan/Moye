import {native,parseNative} from './native.js'
import {decodeDocument} from './markdown.js'
import {compareDialog} from './comparison.js'

// createWritable stages the bytes. Recheck the original before closing the
// stream, too, in case it changed while the staged write was in progress.
export async function writeHandle(doc,handle,data,snapshot,original) {
  async function check() {
    if (original && await diskUpdate(doc,true)) throw Error('CONFLICT')
  }
  await check()
  const writer=await handle.createWritable()
  try {
    await writer.write(data)
    await check()
    await writer.close()
  } catch (err) {
    await writer.abort().catch(()=>{})
    throw err
  }
  const file=await handle.getFile()
  return {disk:snapshot,raw:data,handle,name:handle.name,stamp:file.lastModified,bytes:file.size}
}

export async function diskUpdate(doc,force=false) {
  if (doc.path) {
    const next=await native('peek_doc',{path:doc.path,version:doc.version})
    return next?.version && next.version!==doc.version ? parseNative(next) : null
  }
  if (!doc.handle) return null
  const file=await doc.handle.getFile()
  if (!force && file.lastModified===doc.stamp && file.size===doc.bytes) return null
  const data=decodeDocument(await file.arrayBuffer(),true)
  const stamp=file.lastModified,bytes=file.size
  // Freshly saved drafts may have no explicit EOL. During the session keep
  // the actual bytes' UTF-8 text, including mixed EOLs and exported artwork.
  const matches=doc.raw!=null ? doc.raw===data.raw : doc.disk===data.text &&
    !!doc.bom===data.bom && ((doc.eol || '\n')===data.eol || !data.text.includes('\n'))
  if (matches) {
    Object.assign(doc,{stamp,bytes})
    return null
  }
  return {...data,stamp,bytes,disk:data.text}
}

export function trackExternal({active,blocked,modal,toast,apply,saveCopy,status}) {
  const bar=document.querySelector('#disk-change')
  const notice=bar.querySelector('span'),button=bar.querySelector('[data-action=compare]')
  const dismissed=new WeakMap()
  let reading=false
  function paint() {
    const doc=active()
    bar.hidden=!doc?.external || dismissed.get(doc)===doc.external
    if (bar.hidden) return
    notice.textContent=doc.external.error?'原文件暂时无法读取，编辑内容仍保留':'其他程序已修改此文件'
    button.textContent=doc.external.error?'检查文件':'查看差异'
  }
  function reset(doc) {
    const changed=!!doc.external
    doc.external=null
    dismissed.delete(doc)
    paint()
    if (changed && doc===active()) status()
  }
  async function check(doc,force) {
    const {path,handle,version,disk,raw}=doc
    let next
    try { next=await diskUpdate(doc,force || !!doc.external) }
    catch (err) { next={error:err.message} }
    if (path!==doc.path || handle!==doc.handle || version!==doc.version || disk!==doc.disk || raw!==doc.raw) return
    const old=doc.external
    if (!next) reset(doc)
    else if (!old || old.error!==next.error || old.version!==next.version ||
        old.stamp!==next.stamp || old.raw!==next.raw || old.text!==next.text) {
      doc.external=next
      paint()
      if (doc===active()) status()
    }
    return doc.external
  }
  async function poll(force=false) {
    const doc=active()
    if (reading || !doc || (!doc.path && !doc.handle) || doc.writing ||
        document.hidden || blocked() || document.querySelector('dialog[open]')) return
    reading=true
    try {await check(doc,force)} finally {reading=false}
  }
  // Returning true here ONLY authorizes a separate Save As dialog. The
  // existing write operation must stop after any reload or merge.
  async function resolve(doc,fromSave=false) {
    const snapshot=doc.text
    const next=await check(doc,true)
    if (next===undefined || doc.text!==snapshot) return false
    let copy=false
    if (next?.error) {
      copy=!!await modal('原文件无法读取','<p>文件可能已被移动、删除或失去读取权限。可以另存当前内容，或取消后重新打开文件。</p>','另存为')
    } else if (!next) {
      toast(fromSave?'文件状态已变化，请重新保存':'文件与打开时一致')
    } else {
      const result=await compareDialog(modal,doc,next)
      if (!result || doc.text!==snapshot || doc.external!==next) return false
      if (result.choice==='copy') copy=true
      else {
        if (snapshot!==next.text && result.text!==next.text &&
            !await modal('确认合并结果','<p>未采用的磁盘修改会在下次保存时被覆盖。仍保留编辑区中的对应内容吗？</p>','保留并应用')) return false
        if (doc.text!==snapshot) return false
        await apply(doc,next,result.text)
        reset(doc)
      }
    }
    if (copy && !fromSave) await saveCopy(doc)
    return copy
  }
  window.addEventListener('focus',()=>poll(true))
  document.addEventListener('visibilitychange',()=>poll(true))
  setInterval(poll,4000)
  return {poll,paint,reset,resolve,check,dismiss(){
    const doc=active()
    dismissed.set(doc,doc.external)
    paint()
  }}
}
