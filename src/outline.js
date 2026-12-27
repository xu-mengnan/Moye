import {headingAt} from './folding.js'
import {sectionsOf,sectionChange,peers,canShift,checkChange} from './sections.js'
import {popup} from './menu.js'
import {icon} from './icons.js'
import {escapeHtml as esc} from './markdown.js'
import {copyText} from './syntax.js'
import {$,modal,toast,error} from './ui.js'

export function createOutline({editor,active,readOnly,refresh,analyze,jump}) {
  const nav=$('#outline'), tools=$('#outline-tools'), empty=$('#outline-empty')
  const input=tools.querySelector('input'), level=tools.querySelector('select')
  const toggle=$('[data-action=outlineSearch]'), scroller=nav.closest('.tree')
  let doc,version,all=[],rows=[],sections=[],byLine,shown=[],selected,hint,drag,frame
  const snapshot=()=>editor.view.state.doc
  const valid=(owner,text)=>active()===owner && text===snapshot()
  function highlight(line) {
    const next=rows[headingAt(all,line)]?.firstElementChild
    if (selected===next) return
    selected?.classList.remove('selected')
    selected?.removeAttribute('aria-current')
    selected=next
    selected?.classList.add('selected')
    selected?.setAttribute('aria-current','location')
  }
  function filter() {
    const query=input.value.trim().toLowerCase(), depth=Number(level.value)
    hint?.classList.remove('hint')
    hint=null
    shown=[]
    rows.forEach((row,i)=>{
      const h=all[i]
      row.hidden=!!((depth>0 && h.level!==depth) || (depth<0 && h.level>-depth) ||
        (query && !h.title.toLowerCase().includes(query)))
      if (!row.hidden) shown.push(row.firstElementChild)
    })
    empty.hidden=!!shown.length
    empty.textContent=all.length?'没有匹配的标题':'添加标题后会显示在这里'
  }
  function search(force=tools.hidden) {
    tools.hidden=!force
    toggle.setAttribute('aria-expanded',String(force))
    if (force) {
      $('#toc').classList.remove('collapsed')
      $('#toc .fold').setAttribute('aria-expanded','true')
      tools.scrollIntoView({block:'nearest'})
      input.focus()
      input.select()
    } else {
      input.value=level.value=''
      filter()
    }
  }
  input.oninput=level.onchange=filter
  tools.onkeydown=e=>{
    if (e.isComposing || e.keyCode===229) return
    if (e.key==='Escape') {
      e.preventDefault()
      e.stopPropagation()
      search(false)
      toggle.focus()
    } else if (e.target===input && shown.length) {
      if (e.key==='Enter') {
        e.preventDefault()
        const hit=hint || shown[0]
        hit.click()
      } else if (e.key==='ArrowUp' || e.key==='ArrowDown') {
        e.preventDefault()
        const step=e.key==='ArrowUp'?-1:1
        const i=hint?shown.indexOf(hint):step>0?-1:0
        hint?.classList.remove('hint')
        hint=shown[(i+step+shown.length)%shown.length]
        hint.classList.add('hint')
        hint.scrollIntoView({block:'nearest'})
      }
    }
  }

  function update(headings,roots,changed) {
    const switched=active()!==doc
    if (switched) input.value=level.value=''
    if (switched || version!==snapshot()) stop()
    doc=active()
    version=snapshot()
    sections=sectionsOf(version,roots)
    byLine=new Map(sections.map(s=>[s.line,s]))
    if (!changed && !switched) return
    selected=null
    all=headings
    const min=all.reduce((n,h)=>Math.min(n,h.level),6)
    nav.innerHTML=all.map(h=>{
      const title=esc(h.title), movable=byLine.has(h.line)
      const more=movable?'<span class="outline-more" role="button" tabindex="0" aria-label="'+title+
        ' 的章节操作" title="章节操作">'+icon('more')+'</span>':''
      return '<div class="outline-row" data-line="'+h.line+'"><button data-action="jump" data-line="'+h.line+
        '" style="--level:'+(h.level-min)+'" title="'+title+(movable?' · 拖动调整顺序，右键管理章节':'')+
        '"><span>'+title+'</span></button>'+more+'</div>'
    }).join('')
    rows=Array.from(nav.children)
    filter()
  }
  function fresh() {
    if (valid(doc,version)) return true
    refresh()
    toast('文稿已更新，请重新选择章节')
    return false
  }
  const section=row=>row && byLine.get(Number(row.dataset.line))
  async function run(item,action,target) {
    if (!fresh() || !item || sections[item.index]!==item) return
    const source=version,owner=doc
    if (action==='copy') {
      const ok=await copyText(source.sliceString(item.from,item.to))
      return toast(ok?'已复制本节 Markdown，包含子章节':'无法访问剪贴板，请手动复制')
    }
    if (readOnly()) return toast('切换到编辑或源码模式后可以整理章节')
    if (action==='delete') {
      const sub=item.limit-item.index-1
      if (!await modal('删除章节？','<p>将删除「'+esc(item.title)+'」下的全部内容'+
        (sub?'和 '+sub+' 个子章节':'')+'。可撤销本次操作。</p>','删除章节',true)) return
    }
    if (!valid(owner,source) || readOnly()) return toast('文稿已切换或修改，请重试')
    const edit=sectionChange(source,sections,item,action,target)
    if (!edit) return
    checkChange(source,edit,analyze)
    editor.replace(edit.insert,edit.offset,edit.offset,edit.from,edit.to)
    refresh()
    const line=snapshot().lineAt(edit.from+edit.offset).number
    if (action!=='delete') jump(line)
    const row=rows[headingAt(all,line)]
    if (row && !row.hidden) row.scrollIntoView({block:'nearest'})
    const note={delete:'已删除章节',duplicate:'已在原章节后创建副本',promote:'整节已提升一级',demote:'整节已降低一级'}
    toast((note[action] || '已移动整节，保留原有标题级别')+' · 可撤销')
  }
  function menu(row,point) {
    if (!fresh()) return
    const item=section(row)
    if (!item) return toast('引用和列表中的标题仅支持跳转')
    const near=peers(sections,item), locked=readOnly()
    const op=(id,label,svg,disabled)=>[id,label,svg,undefined,locked || !!disabled]
    popup(row,[
      ['copy','复制章节 Markdown','copy'],op('duplicate','创建章节副本','plus'),null,
      op('up','上移一节','up',!near.up),op('down','下移一节','down',!near.down),
      op('promote','整节提升一级','back',!canShift(sections,item,-1)),
      op('demote','整节降低一级','forward',!canShift(sections,item,1)),null,
      op('delete','删除章节…','trash')
    ],{point,focus:!point,select:action=>run(item,action).catch(error)})
  }
  nav.oncontextmenu=e=>{
    const row=e.target.closest('.outline-row')
    if (row) {e.preventDefault();menu(row,e)}
  }
  nav.onclick=e=>{
    if (e.target.closest('.outline-more')) menu(e.target.closest('.outline-row'))
  }
  nav.onkeydown=e=>{
    if ((e.target.closest('.outline-more') && ['Enter',' '].includes(e.key)) ||
        e.key==='ContextMenu' || (e.shiftKey && e.key==='F10')) {
      e.preventDefault()
      menu(e.target.closest('.outline-row'))
    }
  }

  // Pointer capture also works in WebView2 windows with native file drop
  // enabled. Do not claim a click until the pointer actually starts moving.
  function clearTarget() {
    drag?.row?.classList.remove('drop-before','drop-after')
  }
  function stop() {
    if (!drag) return
    cancelAnimationFrame(frame)
    clearTarget()
    drag.origin.classList.remove('moving')
    nav.classList.remove('dragging')
    const {pointer}=drag
    drag=null
    if (nav.hasPointerCapture(pointer)) nav.releasePointerCapture(pointer)
  }
  function track() {
    if (!drag?.moving) return
    const {x,y,item}=drag
    clearTarget()
    drag.row=drag.target=null
    const box=scroller.getBoundingClientRect()
    if (x<box.left || x>box.right || y<box.top || y>box.bottom) return
    const step=y<box.top+24?-8:y>box.bottom-24?8:0
    if (step) {
      const old=scroller.scrollTop
      scroller.scrollTop+=step
      if (old!==scroller.scrollTop) frame=requestAnimationFrame(track)
    }
    const row=document.elementFromPoint(x,y)?.closest('#outline .outline-row'), target=section(row)
    if (!target || (target.index>=item.index && target.index<item.limit)) return
    const rect=row.getBoundingClientRect()
    const action=y<rect.top+rect.height/2?'before':'after'
    const at=action==='before'?target.from:target.to
    if (at>=item.from && at<=item.to) return
    drag.action=action
    drag.target=target
    drag.row=row
    if (action==='after' && target.limit>target.index+1) {
      const last=sections[target.limit-1]
      const below=rows[headingAt(all,last.line)]
      if (below && !below.hidden) drag.row=below
    }
    drag.row.classList.add('drop-'+action)
  }
  nav.onpointerdown=e=>{
    if (e.button!==0 || !e.isPrimary || e.pointerType==='touch' || readOnly() || !e.target.closest('button')) return
    const origin=e.target.closest('.outline-row'),item=section(origin)
    if (item && valid(doc,version)) drag={item,origin,pointer:e.pointerId,x:e.clientX,y:e.clientY}
  }
  nav.onpointermove=e=>{
    if (!drag || e.pointerId!==drag.pointer) return
    if (!(e.buttons&1)) return stop()
    if (!drag.moving) {
      if (Math.hypot(drag.x-e.clientX,drag.y-e.clientY)<6) return
      nav.setPointerCapture(e.pointerId)
      drag.origin.classList.add('moving')
      nav.classList.add('dragging')
      drag.moving=true
    }
    drag.x=e.clientX
    drag.y=e.clientY
    cancelAnimationFrame(frame)
    track()
  }
  window.addEventListener('pointerup',e=>{
    if (!drag || e.pointerId!==drag.pointer) return
    const {item,target,action}=drag
    stop()
    if (target) run(item,action,target).catch(error)
  })
  nav.onlostpointercapture=nav.onpointercancel=stop
  window.addEventListener('blur',stop)
  window.addEventListener('keydown',e=>{if (e.key==='Escape') stop()})
  return {update,highlight,search}
}
