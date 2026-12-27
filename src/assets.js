import { escapeHtml, imageData } from './markdown.js'
import { desktop, native, relativeImage, writeNative } from './native.js'
import { images, localURLs } from './asset-references.js'

const utf8 = new TextEncoder()
export async function fingerprint(url) {
  // Some WebKit versions do not expose SubtleCrypto for custom app URLs.
  if (!globalThis.crypto?.subtle) return native('asset_fingerprint',{data:url})
  const digest = await crypto.subtle.digest('SHA-256', utf8.encode(url))
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2,'0')).join('')
}

// All three insertion paths supply the same ![name](data:...) markup.
export async function insertPhoto(doc, source, mode, notify, send = native) {
  if (mode === 'embed' || (!desktop && send === native)) return source
  const offset = source.indexOf('](') + 2
  const data = source.slice(offset,-1)
  if (offset < 2 || !imageData.test(data)) return source
  const path = doc.path
  if (path) {
    try {
      const url = await send('save_image',{path,data})
      if (url && path === doc.path) return source.slice(0,offset) + url + ')'
    } catch (err) {
      notify?.(err.message + '，图片已改为嵌入正文')
    }
  }
  // Keep the draft standalone until the picker returns a real document path.
  // Track only pictures inserted by this app, not arbitrary user-authored data URLs.
  try {
    const key = await fingerprint(data)
    doc.photoRefs ??= []
    doc.photoRefs.push(key)
  } catch {
    notify?.('无法登记待保存图片，已保留在正文中')
  }
  return source
}

export async function missingImages(doc) {
  const urls=localURLs(doc.text), resolver=doc.images
  await resolver?.retry?.(urls)
  await resolver?.ready?.()
  const missing=new Set()
  for (const url of urls) {
    const src=resolver?.resolve(url)
    if (!src) missing.add(relativeImage(url))
    else if (typeof Image!=='undefined' && /^(data:image\/|blob:)/i.test(src)) {
      // A readable file with a valid header can still be truncated.
      const img=new Image()
      img.src=src
      try {await img.decode()} catch {missing.add(relativeImage(url))}
    }
  }
  return [...missing]
}

function pathsHTML(paths) {
  return '<pre style="max-height:32vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere">'+
    paths.map(escapeHtml).join('\n')+'</pre>'
}

export async function retryImages(doc,notify) {
  const missing=await missingImages(doc)
  notify(missing.length ? '仍有 '+missing.length+' 张本地图片未载入 · '+missing[0] : '已重新检查本地图片')
}

export async function confirmImages(doc,modal,active) {
  const text=doc.text, resolver=doc.images
  const valid=()=>doc===active() && doc.text===text && doc.images===resolver
  const missing=await missingImages(doc)
  if (!valid()) return false
  if (!missing.length) return true
  const confirm=await modal('有 '+missing.length+' 张本地图片未载入',
    '<p>继续导出将缺少这些图片。可取消并检查路径，补回文件后再试。</p>'+pathsHTML(missing),'仍然导出')
  return !!confirm && valid()
}

// CodeMirror positions are UTF-16 offsets in LF text. Rust's save buffer
// contains the actual BOM and line endings, and uses UTF-8 byte offsets.
async function plan(snapshot, raw, refs, copy) {
  const normalized = raw.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n')
  const urls = images(normalized)
  const editor = normalized === snapshot ? urls : images(snapshot)
  if (urls.length !== editor.length) throw Error('图片位置已变更，请重新保存')
  const counts = new Map(), marked = new Map()
  for (const key of refs) marked.set(key,(marked.get(key) || 0) + 1)
  for (const {url} of urls) counts.set(url,(counts.get(url) || 0) + 1)
  const result = []
  let index = raw.startsWith('\ufeff') ? 1 : 0
  let units = 0, bytes = 0, previous = 0
  for (const [i, {url,from,relative,part}] of urls.entries()) {
    if (url !== editor[i].url) continue
    if (relative) {
      if (!copy) continue
    } else {
      // Ambiguous duplicates may include pre-existing user references.
      if (!marked.size || !imageData.test(url) || counts.get(url) > (marked.get(await fingerprint(url)) || 0)) continue
    }
    while (units < from) {
      if (raw[index] === '\r' && raw[index + 1] === '\n') index++
      index++
      units++
    }
    bytes += utf8.encode(raw.slice(previous,index)).length
    previous = index
    result.push({from:editor[i].from, to:editor[i].from+part.length, relative,
      span:[bytes,bytes + (relative ? utf8.encode(part).length : part.length)]})
  }
  return result
}

export async function saveWithAssets(doc, as, portable, conflict, mode, send = native, modal) {
  const snapshot = doc.text
  let planned = [], saved, failed = false
  const result = await writeNative(doc,as,portable,conflict,async (command,args) => {
    if (args.asNew) {
      const refs=mode!=='embed' && doc.photoRefs || []
      const paths=doc.path || doc.imageBase ? localURLs(snapshot).map(relativeImage) : []
      let copy=paths.length>0
      if (copy && modal) {
        const choice=await modal('另存带图文档',
          '<label class="option">跨目录时复制本地图片<input type="checkbox" name="copy" checked></label>'+
          '<small>复制到新文档的同名 .assets 文件夹并更新引用。原图不变。取消勾选将保留原路径，换目录后可能缺图。</small>'+
          pathsHTML(paths),'选择保存位置')
        if (!choice) return null
        copy=!!choice.copy
      }
      if (refs.length || copy) {
        try {planned = await plan(snapshot,args.text,refs,copy)}
        catch (error) {if (copy) throw error; failed = true}
        if (refs.length) args.assetSpans = planned.filter(p=>!p.relative).map(p=>p.span)
        if (copy) {
          args.copySpans = planned.filter(p=>p.relative).map(({span,relative})=>({span,relative}))
          if (!doc.path && doc.imageBase) args.imageBase=doc.imageBase
        }
      }
    }
    saved = await send(command,args)
    return saved
  })
  if (result && failed) result.assetWarning = '图片未能写入目录，已保留在正文中'
  if (!result || !planned.length) return result
  const changes = []
  let cursor = 0, disk = ''
  for (const [i, {from,to}] of planned.entries()) {
    const insert = saved.replacements?.[i]
    if (!insert) continue
    if (snapshot.slice(from,to)===insert) continue
    changes.push({from,to,insert})
    disk += snapshot.slice(cursor,from) + insert
    cursor = to
  }
  if (planned.some((p,i)=>!saved.replacements?.[i])) result.assetWarning = '部分图片未能写入目录，已保留在正文中'
  if (changes.length) {
    result.raw = saved.text
    result.disk = disk + snapshot.slice(cursor)
    // Never replace a buffer modified while native saving was in progress.
    if (!result.dirty) result.changes = changes
  }
  if (!result.dirty && !result.assetWarning) result.photoRefs = []
  return result
}
