import {icon} from './icons.js'
import {escapeHtml as esc} from './markdown.js'
export const $ = selector => document.querySelector(selector)
export const $$ = selector => [...document.querySelectorAll(selector)]
const mac = /Mac|iPhone|iPad/.test(navigator.platform)
export const mod = mac ? '⌘' : 'Ctrl'
const keys = {
  new:'N',open:'O',save:'S',saveAs:'Shift+S',find:'F',undo:'Z',redo:'Shift+Z',
  bold:'B',italic:'I',strike:'Shift+X',link:'K',code:'E',source:'/',read:'Shift+M',focus:'Shift+F',
  sidebar:'Shift+L',print:'P'
}
const shortcut = id => keys[id] ? mod + '+' + keys[id] : ''
const toolset = [
  ['undo','撤销'],['redo','重做'],null,['complete','Markdown 语法补全'],['heading','段落样式'],null,
  ['bold','加粗'],['italic','斜体'],['strike','删除线'],['code','行内代码'],['quote','引用'],null,
  ['ul','无序列表'],['ol','有序列表'],['task','任务列表'],null,
  ['link','插入链接'],['image','插入图片'],['table','插入表格'],['block','代码块'],['rule','分隔线','minus']
]
const dlg = $('#dialog'), menu = $('#menu')
let hideTimer
export function toast(text) {
  const el = $('#toast')
  el.textContent = text
  el.hidden = false
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => el.hidden = true,3600)
}
export function error(err) {
  if (err.name === 'AbortError') return
  console.warn(err)
  toast(err.name === 'NotAllowedError' ? '未获得写入权限，可从更多菜单下载副本' : err.message || '操作失败')
}
export function initUI(action) {
  $('.brand img').src = $('link[rel=icon]').href
  $('#toolbar').innerHTML = toolset.map(t => {
    if (!t) return '<i class="divider"></i>'
    const [id,title,svg=id] = t
    if (id === 'complete') return '<button class="complete-trigger" data-action="complete" aria-label="Markdown 语法补全" title="Markdown 语法补全（行首 / 或 Ctrl + 空格）"><kbd>/</kbd>补全</button>'
    if (id === 'heading') return '<button id="heading" data-action="heading" title="段落样式"><span>正文</span>'+icon('down')+'</button>'
    return '<button class="icon-btn" data-icon="'+svg+'" title="'+title+'" data-action="'+id+'"></button>'
  }).join('')
  for (const b of $$('button[data-icon]')) {
    if (!b.querySelector('.ico')) b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon))
    if (b.title) b.setAttribute('aria-label',b.title)
    if (keys[b.dataset.action]) b.title += '  ' + shortcut(b.dataset.action)
  }
  const run = (id,btn) => Promise.resolve(action(id,btn)).catch(error)
  document.addEventListener('mousedown',event => {
    if (event.target.closest('#toolbar,#menu')) event.preventDefault()
  })
  document.addEventListener('pointerdown',event => {
    if (!menu.hidden && !menu.contains(event.target) && !menu.trigger?.contains(event.target)) menu.hidden=true
  })
  document.addEventListener('click',event => {
    const button = event.target.closest('[data-action]')
    if (!button || button.disabled) return
    const dismiss = !menu.hidden && button===menu.trigger
    menu.hidden = true
    if (!dismiss) run(button.dataset.action,button)
  })
  window.addEventListener('resize',() => menu.hidden = true)
  document.addEventListener('keydown',event => {
    if (event.isComposing || document.querySelector('dialog[open]')) return
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
        ['ArrowLeft','ArrowRight'].includes(event.key) && !event.target.closest('input,textarea,select')) {
      const id=event.key==='ArrowLeft'?'back':'forward'
      if (!$('[data-action='+id+']').disabled) {event.preventDefault();event.stopPropagation();run(id)}
      return
    }
    if (event.key==='Escape') {
      if (event.target.closest('.cm-editor')?.querySelector('.cm-tooltip-autocomplete')) return
      if (!menu.hidden) menu.hidden=true
      else if (document.activeElement === $('#filter')) run('filter')
      else if (event.target.closest('.cm-search')) return
      else if ($('#app').classList.contains('focused')) run('focus')
      else if (matchMedia('(max-width:900px)').matches && !$('#app').classList.contains('no-side')) run('sidebar')
      return
    }
    if (!menu.hidden && ['ArrowDown','ArrowUp'].includes(event.key)) {
      const list = $$('#menu button')
      list[(list.indexOf(document.activeElement)+(event.key==='ArrowDown'?1:-1)+list.length)%list.length].focus()
      event.preventDefault()
      return
    }
    if (!(mac?event.metaKey:event.ctrlKey) || event.altKey) return
    const key = event.code === 'Slash' ? '/' : event.key.toUpperCase()
    const combination = (event.shiftKey?'Shift+':'') + key
    let id = Object.keys(keys).find(id => keys[id]===combination)
    if (/^[0-6]$/.test(key) && !event.shiftKey) id = 'h'+key
    if (combination==='Y') id = 'redo'
    if (!id) return
    if (['redo','undo'].includes(id)) {
      if (event.target.closest('input,textarea') || $('#app').dataset.mode==='read') return
      // Handle both Windows redo chords before a lowercase Shift+Z can fall back to undo.
      event.stopPropagation()
    }
    if (event.target.closest('input,textarea') && !['save','saveAs','find','open','new','print'].includes(id)) return
    event.preventDefault()
    menu.hidden=true
    run(id)
  },true)
}
export function popup(anchor,items,align='left') {
  menu.innerHTML = items.map(item => {
    if (!item) return '<hr>'
    const [id,label,svg,k=shortcut(id)] = item
    return '<button role="menuitem" data-action="'+id+'">'+(svg?icon(svg):'')+'<span>'+esc(label)+'</span>'+(k?'<kbd>'+esc(k)+'</kbd>':'')+'</button>'
  }).join('')
  menu.trigger = anchor
  menu.hidden = false
  const box = anchor.getBoundingClientRect()
  const l = align==='left' ? box.left : box.right-menu.offsetWidth
  const t = box.bottom + 6 + menu.offsetHeight > innerHeight ? box.top - 6 - menu.offsetHeight : box.bottom+6
  menu.style.left = Math.max(8,Math.min(l,innerWidth-menu.offsetWidth-8))+'px'
  menu.style.top = Math.max(8,t)+'px'
  if (anchor.matches(':focus-visible')) menu.querySelector('button')?.focus()
}
export function modal(title,content,confirm='',danger=false) {
  if (dlg.open) dlg.close()
  dlg.innerHTML = '<form><h2 id="dialog-title">'+esc(title)+'<button type="button" aria-label="关闭" class="icon-btn push" id="close">'+icon('close')+'</button></h2>'+
    content + (confirm ? '<footer><button class="secondary" type="button" id="cancel">取消</button><button type="submit" class="primary'+(danger?' danger':'')+'">'+esc(confirm)+'</button></footer>' : '') + '</form>'
  const form = dlg.querySelector('form')
  $('#close').onclick = () => dlg.close()
  if (confirm) $('#cancel').onclick = () => dlg.close()
  dlg.onclick = e => {
    const bounds = dlg.getBoundingClientRect()
    if (e.target === dlg && (e.clientX < bounds.left || e.clientX > bounds.right ||
        e.clientY < bounds.top || e.clientY > bounds.bottom)) dlg.close()
  }
  return new Promise(resolve => {
    let value
    form.onsubmit = e => { e.preventDefault();value = Object.fromEntries(new FormData(form)); if (e.submitter?.value) value.choice=e.submitter.value;dlg.close() }
    dlg.onclose = () => resolve(value)
    dlg.showModal()
    const input = dlg.querySelector('input[autofocus]')
    if (input) input.select()
  })
}
export function keyHelp() {
  const names = {open:'打开文件',save:'保存文件',saveAs:'另存为',find:'查找与替换',bold:'加粗',italic:'斜体',link:'插入链接',code:'行内代码',source:'编辑 / 源码',read:'切换阅读',focus:'专注模式',sidebar:'显示 / 收起侧栏'}
  const lines = Object.entries(names).map(([id,label])=>[label,shortcut(id)])
  lines.push(['Markdown 语法补全','行首 / 或 Ctrl+空格'],['打开文件夹',mod+'+Shift+O'],['关闭标签',mod+'+W'],['切换标签','Ctrl+Tab'],
    ['搜索文件夹正文',mod+'+Alt+F'],['打开本地链接',mod+'+单击'],['后退 / 前进','Alt+← / →'],
    ['折叠全部标题',mod+'+Alt+['],['展开全部标题',mod+'+Alt+]'])
  lines.splice(4,0,['正文 / 标题',mod+'+0 ~ 6'])
  modal('键盘快捷键',lines.map(([a,b]) => '<div class="option">'+a+'<kbd>'+b+'</kbd></div>').join('')+'<small>部分组合键由浏览器保留，可在独立窗口使用。按 Esc 退出专注。</small>')
}
export function settingsForm(prefs,desktop) {
  const opt = (key, label, list) => '<label class="option">'+label+'<select name="'+key+'">'+list.map(([v,l]) =>
    '<option value="'+v+'"'+(prefs[key]===v?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'
  return modal('阅读与编辑',
    opt('font','正文字体',[['sans','系统黑体'],['serif','宋体 / 衬线']])+
    opt('width','版心宽度',[['660','窄 · 660'],['792','标准 · 792'],['960','宽 · 960']])+
    (desktop ? opt('images','插入图片', [['folder','同名 .assets 目录'],['embed','嵌入 Markdown']]) : '')+
    '<label class="option">记录本地历史版本<input type="checkbox" name="history" '+(prefs.history?'checked':'')+'></label>'+
    '<label class="option">加载网络图片<input type="checkbox" name="remote" '+(prefs.remote?'checked':'')+'></label>'+
    '<small>开启后，预览会向图片所在的网站请求内容。本地草稿仅供恢复，请定期保存 .md 文件。</small>'+
    '<small>墨页 0.5.0　·　离线 Markdown 编辑器</small>','应用')
}
