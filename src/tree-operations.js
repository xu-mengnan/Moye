import {icon} from './icons.js'
import {escapeHtml as esc} from './markdown.js'

export const documentName = /\.(md|markdown|mkd|mdown|mdx|txt)$/i
export const join = (parent,name) => parent ? parent+'/'+name : name
export const parentPath = path => path.slice(0,Math.max(0,path.lastIndexOf('/')))
export const inside = (path,base) => path===base || path.startsWith(base+'/')

export function validName(value,directory,extension='.md') {
  if (!value || value.trim()!==value || value.startsWith('.') || value.endsWith('.') ||
      /[<>:"/\\|?*\u0000-\u001f\u007f]/.test(value) ||
      /^(?:aux|prn|con|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i.test(value))
    throw Error('名称无效，请去掉首尾空格、开头的点或路径符号')
  if (directory) return value
  if (!value.includes('.')) value+=extension
  if (!documentName.test(value)) throw Error('仅支持 .md、.markdown、.mkd、.mdown、.mdx 和 .txt')
  return value
}

// Browser creation is additive only. Never call createWritable() here: a
// file handle returned with create:true may refer to an existing document.
export async function createInBrowser(folder,name,directory) {
  const handle=folder.handle
  if (!handle?.requestPermission || !handle.getFileHandle || !handle.getDirectoryHandle)
    throw Error('当前文件夹为只读导入，请使用桌面版新建')
  if (await handle.requestPermission({mode:'readwrite'})!=='granted')
    throw Error('未获得文件夹写入权限，未新建任何内容')
  for await (const entry of handle.values()) {
    if (entry.name.toLowerCase()===name.toLowerCase())
      throw Error('已有同名文件或文件夹，请换一个名称')
  }
  try {
    if (directory) return await handle.getDirectoryHandle(name,{create:true})
    return await handle.getFileHandle(name,{create:true})
  } catch (e) {
    throw Error('新建失败，请检查文件名及文件夹写入权限（'+e.name+'）')
  }
}

// Use the editor's existing popover so Escape, arrow keys and outside clicks
// follow the rest of the UI. Buttons have their own handlers, not data-action.
export function showOperations(anchor,item,action,point) {
  const menu=document.querySelector('#menu')
  if (!point && !menu.hidden && menu.trigger===anchor) {menu.hidden=true;return}
  menu.replaceChildren()
  menu.trigger=anchor
  function option(label,image,op) {
    const button=document.createElement('button')
    button.type='button'
    button.setAttribute('role','menuitem')
    button.innerHTML=icon(image)+'<span>'+label+'</span>'
    button.onclick=()=>{
      menu.hidden=true
      action(op)
    }
    menu.append(button)
  }
  if (!item.relative || item.directory) {
    option('新建文件','file','new')
    option('新建文件夹','folder','mkdir')
    if (item.relative) menu.append(document.createElement('hr'))
  }
  if (item.relative) {
    option('重命名','edit','rename')
    option('移动到…','folder','move')
  }
  menu.hidden=false
  const box=anchor.getBoundingClientRect()
  const x=point?.clientX || box.left
  const y=point?.clientY || box.bottom+5
  menu.style.left=Math.max(6,Math.min(x,innerWidth-menu.offsetWidth-6))+'px'
  menu.style.top=Math.max(6,Math.min(y,innerHeight-menu.offsetHeight-6))+'px'
  if (!point && anchor.matches(':focus-visible')) menu.querySelector('button')?.focus()
}

const note=directory=>directory
  ? '目录内所有内容将一起变更。随后检查当前文件夹树内的图片引用，最多检查 5000 个条目，经确认才会更新文档。'
  : '只变更此文档，图片目录留在原处。跨目录移动后可确认更新图片路径，未保存的修改会保留。'

export async function nameDialog(modal,item,rename,directory) {
  const title=rename?'重命名':directory?'新建文件夹':'新建文件'
  const initial=rename?item.name:directory?'新建文件夹':'未命名.md'
  const extension=directory ? '' : initial.match(documentName)?.[0] || '.md'
  const location=rename?item.relative:item.relative || item.name
  const choice=modal(title,'<p>'+(rename?'当前项目':'所在文件夹')+'　'+esc(location)+'</p>'+
    '<label>'+(directory?'文件夹名称':'文件名称')+'<input required autofocus name="name" maxlength="255" value="'+esc(initial)+'"></label>'+
    '<small>'+(rename?note(directory):directory?'仅在当前目录下创建。':'不填写扩展名时会自动添加 .md。')+'</small>',rename?'确认重命名':'新建')
  const field=document.querySelector('#dialog input[name=name]')
  if (field) field.setSelectionRange(0,initial.length-extension.length)
  const result=await choice
  if (!result) return
  return validName(result.name,directory,extension)
}

// Browse one directory level at a time. Never recurse through the user's
// drive just to populate a select box, and never accept an arbitrary path.
export async function moveDialog(modal,item,root,entries) {
  const result=modal('移动到…','<p>移动「'+esc(item.name)+'」到所选文件夹</p>'+
    '<div class="tree-target"><div class="tree-breadcrumb"></div>'+
    '<div class="tree-folders" aria-label="目标文件夹"></div></div>'+
    '<small>'+note(item.directory)+'</small>','移动到这里')
  const box=document.querySelector('#dialog .tree-target')
  const trail=box.querySelector('.tree-breadcrumb'), list=box.querySelector('.tree-folders')
  const submit=document.querySelector('#dialog footer .primary')
  let selected=null, request=0
  function folderButton(label,relative,iconName) {
    const button=document.createElement('button')
    button.type='button'
    button.title=label
    if (iconName) button.innerHTML=icon(iconName)
    const span=document.createElement('span')
    span.textContent=label
    button.append(span)
    button.onclick=()=>visit(relative)
    return button
  }
  async function visit(relative) {
    const token=++request
    selected=null
    submit.disabled=true
    trail.replaceChildren(folderButton(root.name,'','folder'))
    let parent=''
    for(const name of relative.split('/').filter(Boolean)) {
      parent=join(parent,name)
      trail.append(' / ',folderButton(name,parent))
    }
    list.textContent='正在读取…'
    let folders
    try {folders=await entries({...root,relative})}
    catch (error) {
      if (token===request) list.textContent=error.message
      return
    }
    if (request!==token || !box.isConnected) return
    selected=relative
    submit.disabled=relative===parentPath(item.relative)
    list.replaceChildren()
    for(const entry of folders) {
      const path=join(relative,entry.name)
      if (!entry.directory || inside(path,item.relative)) continue
      list.append(folderButton(entry.name,path,'folder'))
    }
    if (!list.childElementCount)
      list.textContent=submit.disabled?'当前已在此目录，请先新建其他文件夹':'没有子文件夹，可直接移动到这里'
  }
  visit('')
  if (!await result) return
  return selected
}
