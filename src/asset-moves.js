import { images } from './asset-references.js'
import { fingerprint } from './assets.js'
import { escapeHtml } from './markdown.js'
import { native, pathKey } from './native.js'

const windows=path=>/^[a-z]:[\\/]/i.test(path)
const slash=path=>windows(path) ? path.replaceAll('\\','/') : path
const parent=path=>path.slice(0,path.lastIndexOf('/'))
const normalized=raw=>raw.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n')
// Preserve readable Chinese names but quote URL and Markdown punctuation.
export const quote=name=>name.replace(/[^\p{L}\p{N}._-]/gu,ch=>
  /[!'()*]/.test(ch) ? '%'+ch.charCodeAt(0).toString(16) : encodeURIComponent(ch))

function targetPath(base,relative) {
  const stack=base.split('/')
  for (const name of relative.split('/')) {
    if (!name || name==='.') continue
    if (name==='..') {
      if (stack.length<=1) return null
      stack.pop()
    } else stack.push(name)
  }
  return stack.join('/')
}

// A whole folder move carries images inside that subtree. Images outside it,
// including a sibling .assets directory of a single note, stay where they are.
export function imageChanges(text,previous,path,from,to,directory) {
  const oldBase=parent(slash(previous)), newBase=parent(slash(path))
  const before=slash(from), after=slash(to)
  const key=windows(from) ? value=>value.toLowerCase() : value=>value
  if (!directory && key(oldBase)===key(newBase)) return []
  const changes=[]
  for (const item of images(text)) {
    if (!item.relative) continue
    let target=targetPath(oldBase,item.relative)
    if (!target) continue
    if (directory && key(target).startsWith(key(before+'/')))
      target=after+target.slice(before.length)
    if (key(targetPath(newBase,item.relative) || '')===key(target)) continue
    const base=newBase.split('/'), parts=target.split('/')
    let n=0
    while (n<base.length && n<parts.length && key(base[n])===key(parts[n])) n++
    if (!n || n===parts.length) continue
    const insert=('../'.repeat(base.length-n) || './')+parts.slice(n).map(quote).join('/')
    changes.push({from:item.from,to:item.from+item.part.length,insert})
  }
  return changes
}

// Project LF editor offsets back onto the original file, including a BOM,
// mixed CR, CRLF and LF endings. Only the selected URL bytes may change.
export function rewrite(text,changes,raw=false) {
  let index=raw && text.startsWith('\ufeff') ? 1 : 0
  let units=0, cursor=0, result=''
  for (const {from,to,insert} of changes) {
    while (units<from) {
      if (raw && text[index]==='\r' && text[index+1]==='\n') index++
      units++;index++
    }
    result+=text.slice(cursor,index)+insert
    index+=to-from
    cursor=index
    units=to
  }
  return result+text.slice(cursor)
}

// Short scans stay silent. For a large tree, show counts and a real stop
// button while yielding between batches so Escape works during the scan.
function monitor(modal,signal) {
  let waiting, label, stopped=false, last=performance.now()
  const timer=typeof document!=='undefined' && setTimeout(()=>{
    if (document.querySelector('dialog[open]')) {stopped=true;return}
    waiting=modal('检查工作区图片引用',
      '<p id="asset-progress" role="status">正在检查图片路径…</p>'+
      '<small>文件夹已移动。停止检查会保留文档原文。</small>'+
      '<footer><button type="submit" class="secondary">停止检查</button></footer>')
    label=document.querySelector('#asset-progress')
  },300)
  return {
    get stopped(){return signal?.aborted || stopped || (label && !label.closest('dialog[open]'))},
    async tick(count,found) {
      if (performance.now()-last<25) return
      if (label) label.textContent='已检查 '+count+' 个条目，发现 '+found+' 篇文档需要更新'
      await new Promise(resolve=>setTimeout(resolve,0))
      last=performance.now()
    },
    async close(){
      clearTimeout(timer)
      label?.closest('dialog[open]')?.close()
      await waiting
    }
  }
}

// The rename has finished. Scan the authorized tree read-only, including
// notes outside the moved folder, without opening tabs or granting writes.
export async function repairMovedImages({docs,from,to,directory,scope,modal,toast,apply,signal,entryLimit=5000},send=native) {
  if (!scope || (!directory && parent(slash(from))===parent(slash(to)))) return
  if (!scope.to || !slash(to).endsWith('/'+scope.to)) return toast('文档位置已变化，请检查图片路径')
  const open=new Map(docs.filter(d=>d.path).map(d=>[pathKey(d.path),d]))
  const jobs=[], failures=[]
  const args=relative=>({id:scope.id,relative})
  const root=slash(to).slice(0,-scope.to.length)
  let count=0, limit=''
  async function inspect(path,previous,relative) {
    const doc=open.get(pathKey(path))
    try {
      const raw=doc?.loaded ? doc.raw : await send('workspace_text',args(relative))
      if (typeof raw!=='string') throw Error()
      const affected=text=>imageChanges(text,previous,path,from,to,directory).length
      if ((raw.includes('![') && affected(normalized(raw))) || ((doc?.loaded || doc?.dirty) && affected(doc.text))) {
        // Keep only a digest per candidate, not the entire folder in memory.
        jobs.push({path,previous,doc,relative,digest:await fingerprint(raw)})
      }
    } catch {failures.push(relative)}
  }
  if (directory) {
    const progress=monitor(modal,signal), queue=['']
    try {
      scan: for (const folder of queue) {
        if (progress.stopped) break
        let entries
        try {entries=await send('workspace_entries',args(folder))}
        catch {failures.push(folder || '根目录'); continue}
        for (const item of entries) {
          if (progress.stopped) break scan
          if (count===entryLimit) {
            limit='已达到 '+entryLimit+' 个条目的检查上限，部分文档可能尚未检查。'
            break scan
          }
          count++
          if (!item.name || /^\.|[\\/:\x00-\x1f]/.test(item.name)) continue
          const relative=folder ? folder+'/'+item.name : item.name
          if (item.directory) queue.push(relative)
          else {
            const path=root+relative
            const previous=relative.startsWith(scope.to+'/') ? slash(from)+relative.slice(scope.to.length) : path
            await inspect(path,previous,relative)
          }
          await progress.tick(count,jobs.length)
        }
      }
      if (progress.stopped) return toast('已停止检查，未改写文档 · 已检查 '+count+' 个条目')
    } finally {await progress.close()}
  } else await inspect(to,from,scope.to)
  if (signal?.aborted) return
  if (jobs.length) {
    const names=jobs.map(job=>escapeHtml(job.relative)).join('\n')
    const ok=await modal('更新图片路径',
      '<p>'+(directory?'已检查 '+count+' 个条目。':'文件已移动。')+limit+'以下 '+jobs.length+' 篇文档的本地图片引用需要调整。</p>'+
      '<pre style="max-height:32vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere">'+names+'</pre>'+
      '<small>确认后仅将图片路径改动写入原文件，并同步更新草稿。其他未保存的修改仍保留在编辑区。取消将保留原有路径。</small>',
      '更新图片路径')
    if (!ok || signal?.aborted) return toast('已保留原有图片路径，请检查移动后的文档')
    for (const {path,previous,doc,relative,digest} of jobs) {
      try {
        const granted=await send('workspace_open',args(relative))
        if (pathKey(granted)!==pathKey(path)) throw Error()
        const check=await send('peek_doc',{path:granted})
        if (!check || await fingerprint(check.text)!==digest || (doc?.version && doc.version!==check.version) ||
            (doc && (doc.writing || pathKey(doc.path)!==pathKey(path)))) throw Error()
        const edits=text=>imageChanges(text,previous,path,from,to,directory)
        const raw=check.text, disk=edits(normalized(raw))
        let saved=check
        if (disk.length) saved=await send('save_rebased',{path:granted,version:check.version,text:rewrite(raw,disk,true)})
        if (!doc) continue
        doc.version=saved.version
        if (doc.loaded) {
          doc.disk=normalized(saved.text)
          doc.raw=saved.text
        }
        const changes=doc.loaded || doc.dirty ? edits(doc.text) : []
        if (changes.length || disk.length) apply(doc,changes,rewrite(doc.text||'',changes))
      } catch {failures.push(relative)}
    }
  }
  if (failures.length) toast(limit+'有 '+failures.length+' 项未能检查或更新，请核对权限及外部修改 · '+failures[0])
  else if (jobs.length) toast(limit+'已更新 '+jobs.length+' 篇文档的图片路径')
  else if (limit) toast(limit)
}
