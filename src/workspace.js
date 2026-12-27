import {icon} from './icons.js'
import {desktop, native, pathKey} from './native.js'
import {needsSave} from './history.js'
import {preferences, remember, uid} from './library.js'
import {decodeDocument} from './markdown.js'
import {workspaceSearch, maxSearchBytes} from './workspace-search.js'
import {reviewMove} from './move-dialog.js'
import {linkCheckDialog} from './link-check.js'
import {quickOpen} from './quick-open.js'
import {localRelative, linkTarget, workspaceTarget, savedHandle, saveHandle} from './workspace-state.js'
import {createInBrowser, documentName, inside, join, moveDialog, nameDialog, parentPath, showOperations} from './tree-operations.js'

const order = new Intl.Collator('zh-CN', {numeric:true, sensitivity:'base'})
const compare = (a,b) => Number(b.directory)-Number(a.directory) || order.compare(a.name,b.name)

// Browsers without File System Access supply a flat list via webkitdirectory.
// Keep references to the selected File objects, never read an entire tree at once.
export function folderFromFiles(files) {
  const root = {children:new Map(),pictures:new Map()}
  for (const file of files) {
    const [folder,...parts] = file.webkitRelativePath.split('/')
    if (!folder || !parts.length) continue
    if (parts.some(name=>!name || name.startsWith('.'))) continue
    if (/\.(png|jpe?g|jfif|gif|webp|avif)$/i.test(parts.at(-1))) {
      root.pictures.set(file.webkitRelativePath,file)
      continue
    }
    if (!documentName.test(parts.at(-1))) continue
    root.name ??= folder
    if (folder!==root.name) continue
    let parent = root
    const leaf = parts.pop()
    for (const name of parts) {
      if (!parent.children.has(name)) parent.children.set(name,{name,directory:true,children:new Map()})
      parent = parent.children.get(name)
    }
    parent.children.set(leaf,{name:leaf,directory:false,file})
  }
  return root
}

export async function entries(folder,signal) {
  if (folder.children) return [...folder.children.values()].sort(compare)
  if (folder.handle) {
    const list = []
    for await (const handle of folder.handle.values()) {
      if (signal?.aborted) break
      if (handle.name.startsWith('.')) continue
      const directory = handle.kind==='directory'
      if (directory || documentName.test(handle.name)) list.push({name:handle.name,directory,handle})
    }
    return list.sort(compare)
  }
  return (await native('workspace_entries',{id:folder.id,relative:folder.relative})).sort(compare)
}

// Labels include the shortest distinguishing parent suffix for duplicate names.
export function tabLabels(tabs) {
  const paths = tabs.map(d=>(d.path || d.relativePath || d.name).split(/[\\/]/).filter(Boolean))
  return tabs.map((d,i) => {
    const part = paths[i]
    let n = 1
    while (n<part.length && paths.some((p,j)=>i!==j && p.slice(-n).join('/')===part.slice(-n).join('/'))) n++
    const parents = part.slice(-n,-1)
    return d.name + (parents.length ? ' · '+parents.join('/') : '')
  })
}

export function openTabs(docs, saved, current) {
  const byId = new Map(docs.map(doc=>[doc.id,doc]))
  const tabs = new Set(saved.map(id=>byId.get(id)).filter(Boolean))
  if (current) tabs.add(current)
  return [...tabs]
}

function button(title, image, className='icon-btn') {
  const el = document.createElement('button')
  el.type='button'
  el.title=title
  el.className=className
  el.setAttribute('aria-label',title)
  if (image) el.innerHTML=icon(image)
  return el
}
function label(el, text) {
  const span = document.createElement('span')
  span.textContent = text
  el.append(span)
}

export function createWorkspace({docs,active,activate,queueOpen,receive,fresh,error,toast,flush,modal,moved,busy,locate,recordLocation,checkExternal,analyze,locations,jumpEdit,revealTitle}) {
  const saved = preferences('tabs',[])
  let tabs = openTabs(docs,Array.isArray(saved)?saved:[])
  const strip = document.createElement('div')
  strip.id='tabs'
  strip.setAttribute('role','group')
  strip.setAttribute('aria-label','打开的文档')
  strip.hidden=true
  document.querySelector('.topbar').after(strip)
  const run = fn => async event => {
    try {await fn(event)} catch (err) {error(err)}
  }
  function status() {
    const d = active()
    if (d) strip.children[tabs.indexOf(d)]?.classList.toggle('modified',needsSave(d))
  }

  // A tab is a view. Closing it keeps the document, its undo state and its
  // recovery record. Avoid deleting the last tab or creating blank drafts.
  const closing = new Set()
  async function close(doc) {
    if (tabs.length<=1 || closing.has(doc) || !tabs.includes(doc)) return
    if (doc.writing) return toast('正在保存，请稍后再关闭标签')
    closing.add(doc)
    try {
      const changed = needsSave(doc)
      if ((changed || (!doc.path && doc.text)) && !await flush(doc)) {
        return toast('本地草稿未能保存，已保留标签')
      }
      const i = tabs.indexOf(doc)
      if (i<0 || tabs.length<=1) return
      if (active()===doc) await activate(tabs[i+1] || tabs[i-1])
      if (active()===doc) return
      tabs = tabs.filter(d=>d!==doc)
      sync()
      if (changed) toast('已保留修改，可从最近文档重新打开')
    } finally {
      closing.delete(doc)
    }
  }
  function sync() {
    const current = active()
    tabs = openTabs(docs,tabs.map(d=>d.id),current)
    remember('tabs',tabs.map(d=>d.id))
    strip.hidden=tabs.length<2
    const labels = tabLabels(tabs)
    const nodes = tabs.map((doc,i)=>{
      const row = document.createElement('div')
      row.className='tab'
      row.classList.toggle('active',doc===current)
      row.classList.toggle('modified',needsSave(doc))
      const select = button(labels[i],locations.pinned(doc)?'pin':'file','tab-select')
      label(select,labels[i])
      select.setAttribute('aria-pressed',doc===current)
      select.title=doc.path || doc.relativePath || doc.name
      select.onclick=run(()=>activate(doc))
      const dismiss = button('关闭标签 '+labels[i],'close')
      dismiss.onclick=run(()=>close(doc))
      row.onauxclick=run(event=>{if (event.button===1) return close(doc)})
      row.onmousedown=event=>{if (event.button===1) event.preventDefault()}
      row.append(select,dismiss)
      return row
    })
    const add = button('新建标签','plus')
    add.onclick=fresh
    strip.replaceChildren(...nodes,add)
    if (!strip.hidden) nodes[tabs.indexOf(current)]?.scrollIntoView({block:'nearest',inline:'nearest'})
    markFile()
    if (root?.token && current && opened.has(current) && !relativeOf(current)) {
      // A Save As may have replaced this document's handle.
      opened.delete(current)
      persist()
    }
  }
  strip.addEventListener('wheel',e=>{
    if (!e.deltaX && e.deltaY && !e.ctrlKey && strip.scrollWidth>strip.clientWidth) {
      strip.scrollLeft+=e.deltaY
      e.preventDefault()
    }
  },{passive:false})

  const section=document.createElement('section')
  section.id='workspace'
  const choose=button('打开文件夹','folder','workspace-open')
  label(choose,'打开文件夹')
  choose.title='打开文件夹  Ctrl / ⌘ + Shift + O'
  const resume=button('重新授权文件夹','folder','workspace-open')
  resume.hidden=true
  const find=button('全文搜索','search','workspace-open workspace-find')
  label(find,'全文搜索')
  find.title='全文搜索  Ctrl / ⌘ + Alt + F'
  const hint=document.createElement('kbd')
  hint.textContent=/Mac/.test(navigator.platform)?'⌘ ⌥ F':'Ctrl Alt F'
  find.append(hint)
  const fast=button('快速打开','quick','workspace-open workspace-quick')
  label(fast,'快速打开')
  fast.title='快速打开  Ctrl / ⌘ + Alt + O'
  const chord=document.createElement('kbd')
  chord.textContent=/Mac/.test(navigator.platform)?'⌘ ⌥ O':'Ctrl Alt O'
  fast.append(chord)
  fast.onclick=run(()=>quick())
  const heading=document.createElement('div')
  heading.className='side-heading'
  const fold=button('','down','fold')
  const add=button('新建文件或文件夹','plus','icon-btn push')
  const change=button('切换文件夹','folder')
  const refresh=button('刷新文件夹',null)
  refresh.innerHTML='<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="M21 4v6h-6m6 0a9 9 0 1 0-1 7"/></svg>'
  const quit=button('关闭文件夹','close')
  heading.append(fold,add,change,refresh,quit)
  const tree=document.createElement('nav')
  tree.id='folder-tree'
  tree.className='rows'
  tree.setAttribute('aria-label','文件树')
  const input=document.createElement('input')
  input.type='file'
  input.multiple=true
  input.setAttribute('webkitdirectory','')
  input.hidden=true
  section.append(choose,resume,fast,find,heading,tree,input)
  document.querySelector('#files').before(section)
  heading.hidden=tree.hidden=true
  let root=null
  let opened = new WeakMap()
  let expanded = new Set()
  let writing=false
  let marked
  const stateKey=desktop?'workspace-native':'workspace-browser'
  function persist() {
    if (!root) return remember(stateKey,null)
    const bindings=[]
    if (root.token) {
      for (const doc of docs) {
        const key=relativeOf(doc)
        if (key) bindings.push([doc.id,key])
      }
    }
    remember(stateKey,{path:root.path,token:root.token,expanded:[...expanded],collapsed:tree.hidden,bindings})
  }
  function relativeOf(doc) {
    if (!root || !doc) return ''
    if (desktop && root.path) return localRelative(root.path,doc.path)
    const entry=opened.get(doc)
    if (!entry || (doc.path && pathKey(doc.path)!==entry.path) ||
        (!desktop && entry.handle!==doc.handle)) return ''
    return entry.key
  }
  async function resolveHandle(doc) {
    const source=root, handle=doc.handle
    if (!handle || !source?.handle?.resolve || relativeOf(doc)) return
    // A file may have been opened individually before its folder was selected.
    const parts=await source.handle.resolve(handle).catch(()=>null)
    if (!parts?.length || source!==root || handle!==doc.handle ||
        parts.some(part=>part.startsWith('.'))) return
    opened.set(doc,{key:parts.join('/'),handle})
  }
  // Read just the image named by this Markdown destination. The picker
  // grant applies to this workspace only, including paths with "../".
  async function picture(doc,relative) {
    const source=root
    if (desktop || !source) return
    await resolveHandle(doc)
    if (source!==root || !relativeOf(doc)) return
    const key=workspaceTarget(relativeOf(doc),relative)
    if (!/\.(png|jpe?g|jfif|gif|webp|avif)$/i.test(key)) return
    if (source.pictures) return source.pictures.get(source.name+'/'+key)
    let folder=source.handle
    const parts=key.split('/')
    for(const part of parts.slice(0,-1)) folder=await folder.getDirectoryHandle(part)
    const file=await folder.getFileHandle(parts.at(-1))
    if (source===root) return file.getFile()
  }
  async function restoreBindings(source) {
    let missing=0
    for (const doc of docs) {
      if (root!==source) return
      const binding=opened.get(doc)
      if (!binding || doc.path || doc.handle) continue
      const {key}=binding
      const parts=key.split('/')
      // Old dirty records may not have a disk baseline. Keep them detached
      // rather than assuming that today's disk copy is the one they edited.
      if (doc.changedDraft && typeof doc.disk!=='string') {missing++;continue}
      const baseline=doc.disk ?? doc.text
      try {
        let folder=source.handle
        for (const part of parts.slice(0,-1)) folder=await folder.getDirectoryHandle(part)
        const handle=await folder.getFileHandle(parts.at(-1))
        const resolved=await source.handle.resolve(handle)
        if (!resolved || resolved.join('/')!==key || handle.name!==doc.name) {missing++;continue}
        if (source!==root || opened.get(doc)!==binding || doc.handle || doc.writing ||
            doc.relativePath!==source.name+'/'+key) continue
        // Leave stamp and size unknown so the first check compares actual
        // text and catches changes made while the browser was closed.
        doc.handle=binding.handle=handle
        doc.disk=baseline
        doc.stamp=doc.bytes=undefined
        if (active()===doc) {
          await activate(doc)
          await checkExternal?.()
        }
      } catch {missing++}
    }
    if (source===root && missing) toast(missing+' 篇文稿未能重新关联，已保留本地草稿')
  }
  function markFile() {
    marked?.removeAttribute('aria-current')
    marked=null
    const doc = active()
    if (!doc || !root) return
    const relative=relativeOf(doc)
    if (!relative) return
    marked=Array.from(tree.querySelectorAll('[data-file]')).find(b=>b.dataset.file===relative)
    marked?.setAttribute('aria-current','true')
  }
  async function openFile(item, source) {
    if (source!==root || writing || busy()) return
    let path
    if (desktop) {
      path=await native('workspace_open',{id:source.id,relative:item.relative})
      if (root!==source) return
      await queueOpen([path])
      if (!active()?.path || pathKey(active().path)!==pathKey(path)) return
    } else {
      const existing=docs.find(d=>relativeOf(d)===item.relative)
      if (existing && (item.file || needsSave(existing))) await activate(existing)
      else {
        const file=item.file || await item.handle.getFile()
        if (root!==source) return
        await receive(file,item.handle,source.name+'/'+item.relative)
      }
    }
    if (active() && root===source) {
      opened.set(active(),{key:item.relative,path:pathKey(path),handle:active().handle})
      if (source.token) persist()
      markFile()
      return active()
    }
  }
  async function openRelative(doc,destination) {
    const source=root
    if (!desktop) await resolveHandle(doc)
    const relative=linkTarget(relativeOf(doc),destination)
    let item
    if (desktop) item={relative}
    else {
      let folder=source
      for (const part of relative.split('/')) {
        if (folder!==source && !folder.directory) throw Error('链接路径无效，请检查文稿位置')
        folder=(await entries(folder)).find(entry=>entry.name===part)
        if (!folder) throw Error('文件不存在，请检查链接路径或刷新文件夹')
      }
      if (folder.directory) throw Error('该链接指向目录，请选择文档')
      item={...folder,relative}
    }
    if (source!==root || active()!==doc) throw Error('文档或目录已切换，请重试')
    const target=await openFile(item,source)
    if (!target) throw Error('未能打开链接中的文档，请检查文件位置')
    return target
  }
  async function buffers(scope) {
    const result=[]
    if (!desktop && root?.handle?.resolve) await Promise.all(docs.map(resolveHandle))
    const tabSet=new Set(tabs)
    for (const doc of docs) {
      const relative=relativeOf(doc)
      // A local edit shadows its disk version even if its tab has been closed.
      if ((scope!=='tabs' && relative && needsSave(doc)) ||
          (scope!=='folder' && tabSet.has(doc) && (scope==='tabs' || !relative))) {
        const item={relative,doc}
        if (doc.path && !doc.loaded && !needsSave(doc)) {
          item.read=async()=>{
            const file=await native('peek_doc',{path:doc.path,version:null})
            return file.text.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n')
          }
        }
        result.push(item)
      }
    }
    return result
  }
  async function read(item) {
    if (desktop) {
      const raw=await native('workspace_text',{id:item.id,relative:item.relative})
      return raw.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n')
    }
    const file=item.file || await item.handle.getFile()
    if (file.size>maxSearchBytes) throw Error('文件超过 16 MiB')
    return decodeDocument(await file.arrayBuffer()).text
  }
  const key=relative=>desktop && /^[A-Z]:|^\\\\/i.test(root?.path) ? relative.toLowerCase() : relative
  async function openHit(source,hit) {
    if (source!==root || writing || busy()) return toast('目录已变化或正在操作，请重新搜索')
    recordLocation?.()
    const doc=hit.item.doc
    if (doc) {
      if (!docs.includes(doc) || !await activate(doc)) return
    } else if (!await openFile(hit.item,source)) return
    await locate(hit)
  }
  const search=workspaceSearch({root:()=>root,buffers,entries,read,error,key,open:openHit})
  function quick(showEdits=false) {
    if (writing || busy() || document.querySelector('dialog[open]')) return
    return quickOpen({root,docs,places:locations,entries,relativeOf,key,modal,resolveHandle,
      showEdits,jump:jumpEdit,async open(source,selection){
        if (source!==root || writing || busy()) return toast('文件夹已变化，请重新选择')
        const {doc,item}=selection
        if (doc && !docs.includes(doc)) return
        if (active()!==doc) recordLocation()
        if (doc) await activate(doc)
        else await openFile(item,source)
      }})
  }
  async function checkLinks() {
    if (writing || busy() || document.querySelector('dialog[open]')) return
    const source=root,current=active()
    const drafts=source?await buffers('folder'):[]
    if (source!==root || active()!==current || document.querySelector('dialog[open]')) return
    return linkCheckDialog({root:source,current,entries,read,buffers:drafts,key,analyze},modal,openHit)
  }
  find.onclick=search
  function operations(anchor,item,point) {
    if (writing || busy() || document.querySelector('dialog[open]')) return
    const source=root
    showOperations(anchor,item,run(op=>manage(item,source,op)),point,desktop?revealTitle:null)
  }
  add.onclick=()=>operations(add,root)
  async function manage(item,source,op) {
    if (!source || root!==source || writing || busy()) return
    if (op==='reveal' && desktop && !item.directory && item.relative) {
      const path=await native('workspace_open',{id:source.id,relative:item.relative})
      if (root===source) await native('reveal_doc',{path})
      return
    }
    const create=op==='new' || op==='mkdir'
    if (!desktop) {
      if (!create) return toast('浏览器无法保证移动或重命名时不覆盖其他文件，请使用桌面版')
      if (!item.handle) return toast('浏览器导入的目录为只读。请重新授权打开文件夹或使用桌面版')
    }
    const directory=create ? op==='mkdir' : item.directory
    const old=item.relative || ''
    let target
    if (op==='move') {
      const parent=await moveDialog(modal,item,source,entries)
      if (parent==null) return
      target=join(parent,item.name)
    } else {
      const name=await nameDialog(modal,item,!create,directory)
      if (!name) return
      target=join(create?old:parentPath(old),name)
    }
    if (source!==root || writing || busy()) return
    if (target===old) return toast('名称和位置未变化')
    if (docs.some(doc=>doc.writing)) return toast('正在保存文档，请稍候再试')
    let created
    writing=true
    try {
      if (create) {
        let handle
        if (desktop) await native('workspace_create',{id:source.id,relative:target,directory})
        else handle=await createInBrowser(item,target.split('/').at(-1),directory)
        if (!directory) created={relative:target,handle}
        toast(directory?'已新建文件夹':'已新建文件')
      } else {
        const plan=await reviewMove({root:source,old,target,directory,docs,entries,rename:op==='rename'},modal,toast)
        if (!plan || source!==root || busy()) return
        // Save recovery data before moving the underlying file. The edit
        // buffer and its undo stack stay attached to the same document.
        for (const doc of docs.filter(d=>d.path && needsSave(d))) {
          if (!await flush(doc)) throw Error('本地草稿未能写入，已取消文件操作')
        }
        const [from,to]=await native('workspace_move',{id:source.id,from:old,to:target,directory})
        toast(op==='move'?'已移动到选定文件夹':'已重命名')
        await moved(from,to,directory,plan)
        const remap=key=>inside(key,old)?target+key.slice(old.length):key
        expanded=new Set([...expanded].map(remap))
        for (const doc of docs) {
          const previous=opened.get(doc)
          if (previous && inside(previous.key,old))
            opened.set(doc,{key:remap(previous.key),path:pathKey(doc.path)})
        }
      }
    } finally {
      writing=false
    }
    if (root!==source) return
    for (let path=directory?target:parentPath(target);path;path=parentPath(path)) expanded.add(path)
    await display(root)
    if (root!==source) return
    if (created) await openFile(created,source)
    Array.from(tree.querySelectorAll('[data-entry]')).find(el=>el.dataset.entry===target)
      ?.scrollIntoView({block:'nearest'})
  }
  async function populate(folder,container,source) {
    const message=document.createElement('p')
    message.className='empty'
    message.textContent='正在读取…'
    container.replaceChildren(message)
    let items
    try {
      items=await entries(folder)
    } catch(e) {
      if (source!==root || !message.isConnected) return
      message.textContent='读取失败，请刷新或重新选择文件夹'
      throw e
    }
    if (source!==root || !message.isConnected) return
    if (!items.length) {
      message.textContent='没有可打开的文档'
      return
    }
    const content=document.createDocumentFragment(), reopen=[]
    for (const item of items) {
      item.id=source.id
      item.relative=[folder.relative,item.name].filter(Boolean).join('/')
      const row=button(item.name,item.directory?'down':'file','tree-item')
      row.title=item.relative
      label(row,item.name)
      const node=document.createElement('div')
      node.className='tree-entry'
      node.dataset.entry=item.relative
      const more=button(item.name+' 的文件树操作','more','icon-btn tree-actions')
      more.onclick=()=>operations(more,item)
      node.oncontextmenu=event=>{
        event.preventDefault()
        operations(more,item,event)
      }
      node.append(row,more)
      content.append(node)
      if (item.directory) {
        const open=expanded.has(item.relative)
        row.setAttribute('aria-expanded',open)
        const group=document.createElement('div')
        group.className='tree-group'
        group.hidden=!open
        if (open) reopen.push(()=>populate(item,group,source))
        content.append(group)
        row.onclick=run(async()=>{
          group.hidden=!group.hidden
          row.setAttribute('aria-expanded',!group.hidden)
          if (group.hidden) expanded.delete(item.relative)
          else expanded.add(item.relative)
          persist()
          if (!group.hidden && !group.childElementCount) await populate(item,group,source)
        })
      } else {
        row.dataset.file=item.relative
        row.onclick=run(()=>{if (!writing) return openFile(item,source)})
      }
    }
    container.replaceChildren(content)
    markFile()
    await Promise.all(reopen.map(reload=>reload().catch(error)))
  }
  function display(source,state) {
    marked=null
    const changed=source!==root
    if (changed) {
      opened=new WeakMap()
      expanded=new Set(Array.isArray(state?.expanded)?state.expanded:[])
      if (source?.token && source.token===state?.token && Array.isArray(state.bindings)) {
        for (const pair of state.bindings) {
          if (!Array.isArray(pair)) continue
          const [id,key]=pair
          if (typeof key!=='string' || !documentName.test(key) ||
              key.split('/').some(part=>!part || part.startsWith('.') || /[\\:\x00-\x1f]/.test(part))) continue
          const doc=docs.find(d=>d.id===id && d.relativePath===source.name+'/'+key && d.name===key.split('/').at(-1))
          if (doc && !doc.handle) opened.set(doc,{key})
        }
      }
      tree.hidden=!source || !!state?.collapsed
      if (!desktop && !state && window.indexedDB) {
        const record=source?.token ? {token:source.token,handle:source.handle} : null
        saveHandle(record).catch(()=>{if (record && source===root) toast('浏览器无法记住目录，下次请重新打开文件夹')})
      }
    }
    root=source
    resume.hidden=true
    heading.hidden=!source
    choose.hidden=!!source
    tree.replaceChildren()
    persist()
    if (!source) return
    fold.setAttribute('aria-expanded',!tree.hidden)
    fold.setAttribute('aria-label',source.name)
    fold.title=source.name
    fold.innerHTML=icon('down')
    label(fold,source.name)
    refresh.hidden=!!source.children
    const listing=populate(source,tree,source)
    if (source.token && state?.token===source.token) return Promise.all([listing,restoreBindings(source)])
    return listing
  }
  const nativeFolder=([id,name,path])=>({id,name,path,relative:''})
  async function restore() {
    const state=preferences(stateKey,null)
    if (desktop) {
      const previous=await native('restore_workspace')
      if (!root && previous?.[0]) {
        const source=nativeFolder(previous)
        return display(source,state?.path===source.path?state:null)
      }
      return
    }
    if (!state?.token || !window.indexedDB) return
    const record=await savedHandle().catch(()=>null)
    if (!record?.handle || record.token!==state.token || root) return
    const {handle,token}=record
    const source={handle,token,name:handle.name}
    const granted=await handle.queryPermission({mode:'read'})
    if (root) return
    if (granted==='granted') return display(source,state)
    resume.hidden=false
    label(resume,'重新授权 · '+handle.name)
    resume.onclick=run(async()=>{
      const permission=await handle.requestPermission({mode:'read'})
      if (root) return
      if (permission==='granted') return display(source,state)
      toast('未获得访问权限，请重新选择文件夹')
    })
  }
  // A folder picked from the menubar or keyboard can arrive with the tree hidden.
  // Reveal it only on a successful choice, never on cancel or session restore.
  function showPickedFolder(source) {
    document.querySelector('#app').classList.remove('no-side','focused')
    section.closest('.tree').scrollTop=0
    return display(source)
  }
  async function pick() {
    if (writing || busy()) return
    if (desktop) {
      const result=await native('open_workspace')
      if (result) return showPickedFolder(nativeFolder(result))
      return
    }
    if (window.showDirectoryPicker) {
      let handle
      try {handle=await window.showDirectoryPicker({mode:'read'})}
      catch (e) {
        if (!['SecurityError','TypeError','NotSupportedError'].includes(e.name)) throw e
      }
      if (handle) return showPickedFolder({handle,name:handle.name,token:handle.queryPermission?uid():undefined})
    }
    if (!('webkitdirectory' in input)) return toast('浏览器不支持选择文件夹，请使用「打开」多选文档')
    input.click()
  }
  input.onchange=run(()=>{
    const source=folderFromFiles(input.files)
    input.value=''
    if (!source.name) return toast('所选文件夹中没有可打开的文档')
    return showPickedFolder(source)
  })
  choose.onclick=change.onclick=run(pick)
  fold.onclick=()=>{
    tree.hidden=!tree.hidden
    fold.setAttribute('aria-expanded',!tree.hidden)
    persist()
  }
  refresh.onclick=run(()=>display(root))
  quit.onclick=run(()=>{
    if (writing) return
    const id=root.id
    display(null)
    if (desktop) return native('close_workspace',{id})
  })
  document.addEventListener('keydown',run(event=>{
    if (event.isComposing || event.defaultPrevented || document.querySelector('dialog[open]')) return
    if (!(event.metaKey || event.ctrlKey)) return
    if (event.altKey && !event.shiftKey && event.code==='KeyO') {
      event.preventDefault()
      return quick()
    }
    if (event.altKey && !event.shiftKey && event.code==='KeyF') {
      event.preventDefault()
      return search()
    }
    if (event.altKey) return
    if (event.shiftKey && event.code==='KeyO') {
      event.preventDefault()
      return pick()
    }
    if (tabs.length<=1) return
    if (event.code==='KeyW' && !event.shiftKey) {
      event.preventDefault()
      return close(active())
    }
    if (event.key==='Tab' && event.ctrlKey) {
      event.preventDefault()
      const i=tabs.indexOf(active())+(event.shiftKey ? -1 : 1)
      return activate(tabs[(i+tabs.length)%tabs.length])
    }
  }),true)
  return {sync,status,pick,quick,search,checkLinks,restore,openRelative,picture,rootPath:()=>root?.path,busy:()=>writing}
}
