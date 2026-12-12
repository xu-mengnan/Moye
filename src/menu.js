import {icon} from './icons.js'
import {escapeHtml as esc} from './markdown.js'

// The menubar, paragraph picker and document/tree menus share one popup.
export function closeMenu(restoreFocus=false) {
  const menu=document.querySelector('#menu')
  if (menu.hidden) return
  const trigger=menu.trigger
  if (trigger.dataset.menu) trigger.setAttribute('aria-expanded','false')
  if (restoreFocus && (menu.contains(document.activeElement) || trigger===document.activeElement)) {
    (menu.previous || trigger).focus({preventScroll:true})
  }
  menu.hidden=true
  menu.removeAttribute('aria-labelledby')
  menu.replaceChildren()
  menu.trigger=null
  menu.previous=null
}

export function popup(anchor,items,{point,select,focus,shortcut}={}) {
  const menu=document.querySelector('#menu')
  const dismiss=!point && menu.trigger===anchor
  const previous=menu.previous
  closeMenu(dismiss)
  if (dismiss || !items) return
  menu.trigger=anchor
  if (anchor.dataset.menu) {
    // Keep the editor selection, but never let Enter or Tab type into it under a menu.
    const active=document.activeElement
    menu.previous=previous || (active.closest('#editor,#reader') ? active : null)
    anchor.focus({preventScroll:true})
    anchor.setAttribute('aria-expanded','true')
    menu.setAttribute('aria-labelledby',anchor.id)
  }
  for (const item of items) {
    if (!item) {
      menu.append(document.createElement('hr'))
      continue
    }
    const [id,label,svg,hint=shortcut?.(id),disabled=false]=item
    const button=document.createElement('button')
    button.type='button'
    button.tabIndex=-1
    button.setAttribute('role','menuitem')
    button.disabled=disabled
    button.innerHTML=(svg?icon(svg):'')+'<span>'+esc(label)+'</span>'+(hint?'<kbd>'+esc(hint)+'</kbd>':'')
    if (select) button.onclick=()=>{closeMenu(true);select(id)}
    else button.dataset.action=id
    menu.append(button)
  }
  menu.hidden=false
  menu.scrollTop=0
  const box=anchor.getBoundingClientRect()
  const x=point?.clientX ?? box.left
  const below=box.bottom+(anchor.dataset.menu?3:6)
  const y=point?.clientY ?? (below+menu.offsetHeight>innerHeight-8 && box.top>menu.offsetHeight+8
    ? box.top-menu.offsetHeight-6 : below)
  menu.style.left=Math.max(8,Math.min(x,innerWidth-menu.offsetWidth-8))+'px'
  menu.style.top=Math.max(8,Math.min(y,innerHeight-menu.offsetHeight-8))+'px'
  if (focus ?? (!point && anchor.matches(':focus-visible'))) {
    const enabled=menu.querySelectorAll('button:enabled')
    enabled[focus==='last'?enabled.length-1:0]?.focus()
  }
}

export function initMenus(getItems,shortcut) {
  const bar=document.querySelector('#menubar'), menu=document.querySelector('#menu')
  const buttons=[...bar.querySelectorAll('button')]
  const open=(button,focus)=>popup(button,getItems(button.dataset.menu),{focus,shortcut})
  const activeGroup=()=>menu.trigger?.dataset.menu
  for (const [i,button] of buttons.entries()) {
    button.id='menu-'+button.dataset.menu
    button.tabIndex=i===0?0:-1
    button.setAttribute('role','menuitem')
    button.setAttribute('aria-haspopup','menu')
    button.setAttribute('aria-controls','menu')
    button.setAttribute('aria-expanded','false')
    button.onfocus=()=>{for (const b of buttons) b.tabIndex=b===button?0:-1}
    button.onclick=event=>open(button,event.detail===0)
    button.onpointerenter=event=>{
      if (event.pointerType==='mouse' && activeGroup() && menu.trigger!==button) {
        open(button,false)
      }
    }
  }
  document.addEventListener('mousedown',event=>{
    if (event.target.closest('#toolbar,#menu,#menubar')) event.preventDefault()
  })
  document.addEventListener('pointerdown',event=>{
    if (!menu.contains(event.target) && !menu.trigger?.contains(event.target)) closeMenu()
  })
  window.addEventListener('resize',()=>closeMenu(true))
  window.addEventListener('blur',()=>closeMenu(true))

  // Handle these keys before CodeMirror can move the caret or change the selection.
  return event=>{
    const {key,target}=event
    const root=activeGroup()?menu.trigger:target.closest('#menubar button')
    if (event.metaKey || event.ctrlKey || event.altKey) {
      closeMenu(true)
      return false
    }
    if (key==='F10' && !event.shiftKey && bar.getClientRects().length) {
      if (menu.hidden) open(buttons[0],true)
      else closeMenu(true)
    } else if (key==='Escape' && !menu.hidden) closeMenu(true)
    else if (root && (key==='ArrowRight' || key==='ArrowLeft')) {
      const next=buttons[(buttons.indexOf(root)+(key==='ArrowRight'?1:-1)+buttons.length)%buttons.length]
      if (activeGroup()) open(next,true)
      else next.focus()
    } else if (root && menu.hidden && (key==='ArrowDown' || key==='ArrowUp')) {
      open(root,key==='ArrowUp'?'last':true)
    } else if (!menu.hidden && ['ArrowDown','ArrowUp','Home','End'].includes(key)) {
      const list=[...menu.querySelectorAll('button:enabled')]
      const idx=list.indexOf(document.activeElement)
      const forward=key==='ArrowDown'
      if (key==='Home' || idx<0 && forward) list[0]?.focus()
      else if (key==='End' || idx<0) list.at(-1)?.focus()
      else list.at((idx+(forward?1:-1))%list.length)?.focus()
    } else {
      if (key==='Tab' && activeGroup()) {
        menu.trigger.focus()
        closeMenu()
      } else if (key==='Tab' || (!menu.hidden && !menu.contains(target) && !bar.contains(target))) closeMenu(true)
      return false
    }
    event.preventDefault()
    event.stopPropagation()
    return true
  }
}
