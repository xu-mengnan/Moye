import { images, documentLinks } from './asset-references.js'
import { fingerprint } from './assets.js'
import { native, pathKey } from './native.js'
import {walkWorkspace} from './workspace-scan.js'

const windows=path=>/^(?:[a-z]:[\\/]|\\\\|\/\/)/i.test(path)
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
function changesFor(refs,previous,path,from,to,directory,documents,root) {
  const oldBase=parent(slash(previous)), newBase=parent(slash(path))
  const before=slash(from), after=slash(to)
  const key=windows(from) ? value=>value.toLowerCase() : value=>value
  if (!documents && !directory && key(oldBase)===key(newBase)) return []
  const changes=[]
  for (const item of refs) {
    if (!item.relative) continue
    let target=targetPath(oldBase,item.relative)
    if (!target) continue
    if (documents && root && !key(target).startsWith(key(slash(root).replace(/\/+$/,'')+'/'))) continue
    if ((documents && !directory && key(target)===key(before)) ||
        (directory && key(target).startsWith(key(before+'/'))))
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

export function imageChanges(text,previous,path,from,to,directory) {
  return changesFor(images(text),previous,path,from,to,directory,false)
}

export function linkChanges(text,previous,path,from,to,directory,root) {
  return changesFor(documentLinks(text),previous,path,from,to,directory,true,root)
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

const key=p=>windows(p || '')?slash(p).toLowerCase():pathKey(p)
const signature=async text=>fingerprint(text)

function edits(text,job,plan) {
  const args=[text,job.previous,job.path,plan.from,plan.to,plan.directory]
  const links=linkChanges(...args,plan.root)
  const taken=new Set(links.map(e=>e.from))
  const pictures=imageChanges(...args).filter(e=>!taken.has(e.from))
  return {links,pictures,all:[...links,...pictures].sort((a,b)=>a.from-b.from)}
}

function describe(text,patch,draft) {
  const links=new Set(patch.links)
  let line=1,pos=0
  return patch.all.map(edit=>{
    while (pos<edit.from) if (text[pos++]==='\n') line++
    return {line,draft,kind:links.has(edit)?'链接':'图片',before:text.slice(edit.from,edit.to),after:edit.insert}
  })
}

// Plan before the native rename. A scan never grants write access or opens
// tabs. Keep just the paths, preview rows and baselines for affected files.
export async function planReferences({root,old,target,directory,docs,entries,stopped,progress,limit=5000},send=native) {
  const prefix=slash(root.path).replace(/\/+$/,'')+'/'
  const plan={root:root.path,id:root.id,from:prefix+old,to:prefix+target,directory,jobs:[]}
  const opened=new Map(docs.filter(d=>d.path).map(d=>[key(d.path),d]))
  const list=entries || (folder=>send('workspace_entries',{id:root.id,relative:folder.relative || ''}))
  plan.stats=await walkWorkspace({root,entries:list,limit,stopped,progress,async visit(item){
    const previous=prefix+item.relative
    const moved=directory?key(previous).startsWith(key(plan.from+'/')):key(previous)===key(plan.from)
    const relative=moved?target+item.relative.slice(old.length):item.relative
    const doc=opened.get(key(previous))
    const raw=doc?.loaded?doc.raw:await send('workspace_text',{id:root.id,relative:item.relative})
    if (typeof raw!=='string') throw Error('无法读取内容')
    const original=normalized(raw)
    const draft=doc && (doc.loaded || doc.dirty) && doc.text!==original ? doc.text:null
    const job={doc,previous,path:prefix+relative,relative}
    const disk=edits(original,job,plan)
    const local=draft!=null?edits(draft,job,plan):null
    if (!disk.all.length && !local?.all.length) return
    const rows=describe(original,disk,false)
    if (local) rows.push(...describe(draft,local,true))
    plan.jobs.push({...job,rows,digest:await signature(raw),draft:draft!=null?await signature(draft):null})
  }})
  return plan
}

// Grant and recheck only the reviewed files. The disk patch is computed
// against disk bytes; the buffer patch is computed against its own text.
export async function applyReferences(plan,{from,to,docs,apply},send=native) {
  if (key(plan.from)!==key(from) || key(plan.to)!==key(to))
    throw Error('移动后的位置与预览不一致，未改写文档')
  const failures=[]
  let savedCount=0
  for(const job of plan.jobs) {
    try {
      const {relative,doc}=job
      const grant=await send('workspace_open',{id:plan.id,relative})
      if (key(grant)!==key(job.path)) throw Error('路径已变化')
      const check=await send('peek_doc',{path:grant})
      if (!check || await signature(check.text)!==job.digest || (doc?.version && doc.version!==check.version))
        throw Error('磁盘文件已变化')
      const original=normalized(check.text)
      const buffer=doc && (doc.loaded || doc.dirty)?doc.text:null
      const dirty=buffer!=null && buffer!==original
      if ((dirty?await signature(buffer):null)!==job.draft ||
          (doc && (doc.writing || key(doc.path)!==key(grant) || !docs.includes(doc))) ||
          (!doc && docs.some(d=>key(d.path)===key(grant)))) throw Error('编辑内容或文稿位置已变化')
      const disk=edits(original,job,plan).all
      const changes=dirty?edits(buffer,job,plan).all:disk
      const saved=disk.length?await send('save_rebased',{
        path:grant,version:check.version,text:rewrite(check.text,disk,true)
      }):check
      if (doc) {
        if ((buffer!=null && buffer!==doc.text) || key(doc.path)!==key(grant))
          throw Error('写入期间编辑区已变化，请检查外部修改')
        doc.version=saved.version
        if (doc.loaded) {
          doc.disk=normalized(saved.text)
          doc.raw=saved.text
        }
        apply(doc,buffer!=null?changes:[],buffer!=null?rewrite(buffer,changes):doc.text,dirty)
      }
      savedCount++
    } catch (err) {failures.push({path:job.relative,reason:err.message || '无法更新'})}
  }
  return {savedCount,failures}
}
