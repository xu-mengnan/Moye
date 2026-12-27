import {decodeDocument, encodeDocument, fileName, coverURI, escapeHtml, imageData} from './markdown.js'
import {draft} from './library.js'
import mountain from './mountains.svg'
import prose from './prose.css'
import { desktop, native } from './native.js'
import { diskUpdate,writeHandle } from './external.js'

export {mountain}
const types = [{description:'Markdown 和文本',accept:{'text/markdown':['.md','.markdown','.mdown','.mkd','.mdx'],'text/plain':['.txt']}}]
const fallback = error => ['SecurityError','TypeError','NotSupportedError'].includes(error.name)
export async function openFiles(input, receive) {
  if (window.showOpenFilePicker) {
    let handles
    try { handles = await window.showOpenFilePicker({types,multiple:true}) }
    catch (err) { if (!fallback(err)) throw err }
    if (handles) {
      for (const handle of handles) await receive(await handle.getFile(),handle)
      return
    }
  }
  input.click()
}
export async function importFile(file,handle) {
  if (!/\.(?:md|markdown|mdown|mkd|mdx|txt)$/i.test(file.name)) throw Error('请选择 Markdown 或 TXT 文本文件')
  let data
  try { data = decodeDocument(await file.arrayBuffer(),!!handle) }
  catch { throw Error('文件无法读取，请确认它是 UTF-8 编码的文本') }
  return {...draft(file.name), ...data, handle, disk:data.text, stamp:file.lastModified, bytes:file.size}
}

export function download(name, text, mime) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], {type:mime + ';charset=utf-8'}))
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url),60000)
}

export async function saveExport(doc,name,file,format) {
  if (!desktop) {
    download(name,file,file.type)
    return true
  }
  const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(Error('无法读取导出数据'))
    reader.readAsDataURL(file)
  })
  return native(format==='zip'?'export_zip':'export_pdf',{name,source:doc.path || null,data})
}

// Keep the sample portable outside the app by exporting its artwork as an embedded JPEG.
let jpeg
export async function portable(text) {
  if (!text.includes('](' + coverURI + ')')) return text
  if (!jpeg) {
    const img = new Image()
    img.src = mountain
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 1395
    canvas.height = 300
    canvas.getContext('2d').drawImage(img,0,0,1395,300)
    jpeg = canvas.toDataURL('image/jpeg',.94)
  }
  return text.replaceAll('](' + coverURI + ')', '](' + jpeg + ')')
}
export async function saveFile(doc,as,conflict,downloadOnly=false) {
  let handle = !as && doc.handle
  if (handle) {
    if (await diskUpdate(doc,true).catch(()=>true)) {
      if (!await conflict()) return
      handle = null
    }
  }
  if (!downloadOnly && !handle && window.showSaveFilePicker) {
    try { handle = await window.showSaveFilePicker({types,suggestedName:fileName(doc.name)}) }
    catch (e) { if (!fallback(e)) throw e }
  }
  const snapshot = doc.text
  const data = doc.handle && doc.raw!=null && snapshot===doc.disk ? doc.raw : await portable(encodeDocument(doc))
  if (!handle) {
    download(fileName(doc.name),data,'text/markdown')
    return {message:'已请求下载 Markdown 副本，请查看下载目录',saved:false}
  }
  const original=doc.handle && (handle===doc.handle || await handle.isSameEntry?.(doc.handle))
  try {
    Object.assign(doc,await writeHandle(doc,handle,data,snapshot,original))
  } catch (err) {
    if (err.message==='CONFLICT') throw Error('原文件已变化，请重新检查或选择其他位置')
    throw err
  }
  return {message:'已保存到 ' + doc.name,saved:true}
}

export async function exportPage(doc, render) {
  const title = doc.name.replace(/\.[^.]+$/,'')
  if (doc.images?.ready) {
    render(doc.text)
    await doc.images.ready()
  }
  const html = await render(doc.text, {exporting:true})
  const body = doc.images?.embed ? await doc.images.embed(html) : html
  const page = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="referrer" content="no-referrer"><title>' + escapeHtml(title) + '</title>' +
    '<style>:root{--ink:#252c2d;--muted:#6a7774;--accent:#216f60;--quiet:#f3f5f4;--wash:#f1f7f5;--line:#e1e6e4;--mono:Consolas,monospace}' +
    'body{max-width:792px;margin:5vh auto;padding:0 5%;color:var(--ink);font:16px/1.85 system-ui,"Microsoft YaHei",sans-serif}' +
    prose + (html.includes('class="katex"') ? document.getElementById('katex-styles').textContent : '') + '</style></head><body><article class="prose">' + body + '</article></body></html>'
  if (desktop) return native('export_html',{name:title+'.html',text:page})
  download(title+'.html',page,'text/html')
  return true
}
export async function photoData(file) {
  if (file.size>4*1024*1024) throw Error('图片超过 4 MB，请压缩后再插入')
  const src = await new Promise((resolve,reject) => {
    const r = new FileReader()
    r.onerror = () => reject(Error('图片读取失败'))
    r.onload = () => resolve(r.result)
    r.readAsDataURL(file)
  })
  if (!imageData.test(src)) throw Error('请选择 PNG、JPEG、GIF 或 WebP 图片')
  return '![' + file.name.replace(/\.[^.]+$/,'').replace(/[\[\]\\\r\n]/g,'') + '](' + src + ')'
}
