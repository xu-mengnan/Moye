import {native,writeNative} from './native.js'
import {writeHandle} from './external.js'
import {encodeDocument} from './markdown.js'

// A background save can only update the exact document we read. It must never
// request permission, fall back to a picker/download, or resolve a conflict.
export async function writeBack(source,portable,send=native) {
  if (source.path && source.loaded && source.version) {
    return writeNative(source,false,portable,()=>{throw Error('CONFLICT')},send)
  }
  const handle=source.handle
  if (!handle || await handle.queryPermission?.({mode:'readwrite'})!=='granted')
    throw Error('尚未获得文件写入权限')
  const data=await portable(encodeDocument(source))
  return writeHandle(source,handle,data,source.text,true)
}

export function autoSave({enabled,blocked,write,committed,failed,status,delay=3000}) {
  const timers=new Map(), running=new Map(), paused=new WeakMap()
  function cancel(doc) {
    clearTimeout(timers.get(doc))
    return timers.delete(doc)
  }
  function pause(doc,reason) {
    cancel(doc)
    paused.set(doc,reason)
  }
  function manual(doc) {
    paused.delete(doc)
    if (doc.text===doc.disk) cancel(doc)
  }
  function schedule(doc,ms=delay) {
    cancel(doc)
    if (!enabled() || paused.has(doc) || (!doc.handle && !(doc.path && doc.loaded && doc.version)) ||
        typeof doc.disk!=='string' || (!doc.writing && doc.disk===doc.text) || !doc.text.trim()) return
    const {id,path,handle}=doc
    const same=()=>doc.id===id && doc.path===path && doc.handle===handle
    timers.set(doc,setTimeout(()=>{
      timers.delete(doc)
      if (!enabled() || !same() || paused.has(doc)) return
      if (doc.writing || blocked(doc)) return schedule(doc,600)
      if (doc.disk===doc.text) return
      if (doc.external) {
        pause(doc,'请先检查外部修改')
        status(doc)
        return
      }
      // Keep the saved baseline separate from edits made during I/O. In
      // particular, undoing back to the old disk text still needs a new save.
      const snapshot={...doc}
      doc.writing=true
      const job=Promise.resolve().then(()=>write(snapshot)).then(async result=>{
        if (!same()) return
        if (!result) throw Error('未能写入原文件')
        Object.assign(doc,result,{dirty:doc.text!==result.disk,changedDraft:false})
        await committed(doc)
      }).catch(err=>{
        if (!same()) return
        const reason=err.message==='CONFLICT' ? '原文件已变化' :
          err.name==='NotAllowedError' ? '未获得文件写入权限' : err.message || '写入失败'
        pause(doc,reason)
        failed(doc,reason)
      }).finally(()=>{
        doc.writing=false
        running.delete(doc)
        status(doc)
      })
      running.set(doc,job)
      status(doc)
    },ms))
  }
  function state(doc) {
    if (running.has(doc)) return ['正在自动保存…','保存中','正在写入原文件']
    if (!enabled() || doc.text===doc.disk || (!doc.path && !doc.handle)) return
    if (paused.has(doc)) return ['自动保存暂停','已暂停',paused.get(doc)+'，请检查后手动保存']
    if (!doc.text.trim()) return ['清空需手动保存','手动保存','为避免误删全文，空白内容只会手动写入']
    if (timers.has(doc)) return ['等待自动保存','待保存','停止输入 3 秒后写回原文件']
  }
  return {schedule,cancel,pause,manual,state,pending:doc=>running.get(doc),waiting:()=>timers.size>0,
    stop(){for (const doc of timers.keys()) cancel(doc)}}
}
