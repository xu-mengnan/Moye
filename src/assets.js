import { GFM, parser } from '@lezer/markdown'
import { imageData } from './markdown.js'
import { desktop, native, writeNative } from './native.js'

const markdown = parser.configure(GFM)
const utf8 = new TextEncoder()
async function fingerprint(url) {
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

function images(text) {
  const list = []
  markdown.parse(text).iterate({enter(node) {
    if (node.name === 'URL' && node.node.parent.name === 'Image') {
      list.push({from:node.from, to:node.to, url:text.slice(node.from,node.to)})
    }
  }})
  return list
}

// CodeMirror positions are UTF-16 offsets in LF text. Rust's save buffer
// contains the actual BOM and line endings, and uses UTF-8 byte offsets.
async function plan(snapshot, raw, refs) {
  const normalized = raw.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n')
  const urls = images(normalized)
  const editor = normalized === snapshot ? urls : images(snapshot)
  if (urls.length !== editor.length) return []
  const counts = new Map(), marked = new Map()
  for (const key of refs) marked.set(key,(marked.get(key) || 0) + 1)
  for (const {url} of urls) counts.set(url,(counts.get(url) || 0) + 1)
  const result = []
  let index = raw.startsWith('\ufeff') ? 1 : 0
  let units = 0, bytes = 0, previous = 0
  for (const [i, {url,from}] of urls.entries()) {
    if (url !== editor[i].url || !imageData.test(url)) continue
    // Ambiguous duplicates may include pre-existing user references.
    if (counts.get(url) > (marked.get(await fingerprint(url)) || 0)) continue
    while (units < from) {
      if (raw[index] === '\r' && raw[index + 1] === '\n') index++
      index++
      units++
    }
    bytes += utf8.encode(raw.slice(previous,index)).length
    previous = index
    // A validated base64 data URL is ASCII.
    result.push({from:editor[i].from, to:editor[i].to, span:[bytes,bytes + url.length]})
  }
  return result
}

export async function saveWithAssets(doc, as, portable, conflict, mode, send = native) {
  const snapshot = doc.text
  let planned = [], saved, failed = false
  const result = await writeNative(doc,as,portable,conflict,async (command,args) => {
    if (args.asNew && mode !== 'embed' && doc.photoRefs?.length) {
      try {planned = await plan(snapshot,args.text,doc.photoRefs)}
      catch {failed = true}
      args.assetSpans = planned.map(p => p.span)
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
    changes.push({from,to,insert})
    disk += snapshot.slice(cursor,from) + insert
    cursor = to
  }
  if (changes.length !== planned.length) result.assetWarning = '部分图片未能写入目录，已保留在正文中'
  if (changes.length) {
    result.raw = saved.text
    result.disk = disk + snapshot.slice(cursor)
    // Never replace a buffer modified while native saving was in progress.
    if (!result.dirty) result.changes = changes
  }
  if (!result.dirty && !result.assetWarning) result.photoRefs = []
  return result
}
