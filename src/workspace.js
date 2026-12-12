import {icon} from './icons.js'
import {desktop, native, pathKey} from './native.js'
import {needsSave} from './history.js'
import {preferences, remember} from './library.js'
import {createInBrowser, documentName, inside, join, moveDialog, nameDialog, parentPath, showOperations} from './tree-operations.js'

const order = new Intl.Collator('zh-CN', {numeric:true, sensitivity:'base'})
const compare = (a,b) => Number(b.directory)-Number(a.directory) || order.compare(a.name,b.name)

// Browsers without File System Access supply a flat list via webkitdirectory.
// Keep references to the selected File objects, never read an entire tree at once.
export function folderFromFiles(files) {
  const root = {children:new Map()}
  for (const file of files) {
    const [folder,...parts] = file.webkitRelativePath.split('/')
    if (!folder || !parts.length || !documentName.test(parts.at(-1))) continue
    if (parts.some(name=>!name || name.startsWith('.'))) continue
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

export async function entries(folder) {
  if (folder.children) return [...folder.children.values()].sort(compare)
  if (folder.handle) {
    const list = []
    for await (const handle of folder.handle.values()) {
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

export function createWorkspace({docs,active,activate,queueOpen,receive,fresh,error,toast,flush,modal,moved,busy}) {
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
      const select = button(labels[i],'file','tab-select')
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
  section.append(choose,heading,tree,input)
  document.querySelector('#files').before(section)
  heading.hidden=tree.hidden=true
  let root=null
  let opened = new WeakMap()
  let expanded = new Set()
  let writing=false
  let marked
  function markFile() {
    marked?.removeAttribute('aria-current')
    marked=null
    const doc = active()
    if (!doc || !root) return
    const relative=opened.get(doc)
    if (!relative || (doc.path && pathKey(doc.path)!==relative.path)) return
    marked=Array.from(tree.querySelectorAll('[data-file]')).find(b=>b.dataset.file===relative.key)
    marked?.setAttribute('aria-current','true')
  }
  async function openFile(item, source) {
    let path
    if (desktop) {
      path=await native('workspace_open',{id:source.id,relative:item.relative})
      if (root!==source) return
      await queueOpen([path])
      if (!active()?.path || pathKey(active().path)!==pathKey(path)) return
    } else {
      const file=item.file || await item.handle.getFile()
      if (root!==source) return
      const existing=docs.find(d=>opened.get(d)?.key===item.relative)
      if (existing && item.file) await activate(existing)
      else await receive(file,item.handle,source.name+'/'+item.relative)
    }
    if (active() && root===source) {
      opened.set(active(),{key:item.relative,path:pathKey(path)})
      markFile()
    }
  }
  function operations(anchor,item,point) {
    if (writing || busy() || document.querySelector('dialog[open]')) return
    const source=root
    showOperations(anchor,item,run(op=>manage(item,source,op)),point)
  }
  add.onclick=()=>operations(add,root)
  async function manage(item,source,op) {
    if (!source || root!==source || writing || busy()) return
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
        // Save recovery data before moving the underlying file. The edit
        // buffer and its undo stack stay attached to the same document.
        for (const doc of docs.filter(d=>d.path && needsSave(d))) {
          if (!await flush(doc)) throw Error('本地草稿未能写入，已取消文件操作')
        }
        const [from,to]=await native('workspace_move',{id:source.id,from:old,to:target,directory})
        toast(op==='move'?'已移动到选定文件夹':'已重命名')
        await moved(from,to,directory)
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
  function display(source) {
    marked=null
    if (source!==root) {
      opened=new WeakMap()
      expanded=new Set()
    }
    root=source
    tree.hidden=heading.hidden=!source
    choose.hidden=!!source
    tree.replaceChildren()
    if (!source) return
    fold.setAttribute('aria-expanded','true')
    fold.setAttribute('aria-label',source.name)
    fold.title=source.name
    fold.innerHTML=icon('down')
    label(fold,source.name)
    refresh.hidden=!!source.children
    return populate(source,tree,source)
  }
  async function pick() {
    if (writing || busy()) return
    if (desktop) {
      const result=await native('open_workspace')
      if (result) return display({id:result[0],name:result[1],relative:''})
      return
    }
    if (window.showDirectoryPicker) {
      let handle
      try {handle=await window.showDirectoryPicker({mode:'read'})}
      catch (e) {
        if (!['SecurityError','TypeError','NotSupportedError'].includes(e.name)) throw e
      }
      if (handle) return display({handle,name:handle.name})
    }
    if (!('webkitdirectory' in input)) return toast('浏览器不支持选择文件夹，请使用「打开」多选文档')
    input.click()
  }
  input.onchange=run(()=>{
    const source=folderFromFiles(input.files)
    input.value=''
    if (!source.name) return toast('所选文件夹中没有可打开的文档')
    return display(source)
  })
  choose.onclick=change.onclick=run(pick)
  fold.onclick=()=>{
    tree.hidden=!tree.hidden
    fold.setAttribute('aria-expanded',!tree.hidden)
  }
  refresh.onclick=run(()=>display(root))
  quit.onclick=run(()=>{
    if (writing) return
    const id=root.id
    display(null)
    if (desktop) return native('close_workspace',{id})
  })
  document.addEventListener('keydown',run(event=>{
    if (event.isComposing || event.defaultPrevented || event.altKey || document.querySelector('dialog[open]')) return
    if (!(event.metaKey || event.ctrlKey)) return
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
  return {sync,status,pick,busy:()=>writing}
}
