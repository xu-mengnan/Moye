import { EditorState, Prec, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, keymap } from '@codemirror/view'
import { codeFolding, foldedRanges, foldEffect, unfoldEffect } from '@codemirror/language'
import { codeFoldLines } from './code-blocks.js'

// The outline parser already knows which lines are headings (including
// multi-line Setext headings). A section ends before the next peer or ancestor.
export function headingRanges(doc, headings) {
  const stack = [], ranges = []
  for (let i = headings.length - 1; i >= 0; i--) {
    const h = headings[i]
    while (stack.length && stack.at(-1).level > h.level) stack.pop()
    const last = stack.length ? stack.at(-1).line - 1 : doc.lines
    stack.push(h)
    const end = h.endLine ?? h.line
    if (last <= end) continue
    const from = doc.line(end).to, to = doc.line(last).to
    const body = doc.iterRange(from, to)
    while (!body.next().done && !/\S/.test(body.value)) {}
    if (!body.done) ranges.push({start:doc.line(h.line).from, from, to, title:h.title})
  }
  return ranges.reverse()
}

function label(button, title, folded) {
  button.setAttribute('aria-expanded', String(!folded))
  button.title = (folded ? '展开' : '折叠') + '「' + title + '」'
  button.setAttribute('aria-label', button.title)
}

function control() {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'heading-fold'
  return button
}

const setRanges = StateEffect.define()

function foldedStarts(state) {
  const starts = new Set()
  foldedRanges(state).between(0, state.doc.length, from => { starts.add(from) })
  return starts
}

function collapse(view, ranges) {
  if (!ranges.length) return false
  const {head, anchor} = view.state.selection.main
  // Never leave a caret or an active selection inside invisible text.
  const containing = ranges.find(r => (r.from < head && head <= r.to) || (r.from < anchor && anchor <= r.to))
  view.dispatch({
    effects:ranges.map(r => foldEffect.of(r)),
    selection:containing ? {anchor:containing.from} : undefined
  })
  return true
}

function latest(view, refresh) {
  if (view.state.field(outline).stale) refresh?.()
  return view.state.field(outline).ranges
}

class Arrow extends WidgetType {
  constructor(title, folded, refresh) {
    super()
    Object.assign(this, {title, folded, refresh})
  }
  eq(other) { return this.title===other.title && this.folded===other.folded }
  toDOM(view) {
    const button = control()
    label(button, this.title, this.folded)
    button.onmousedown = e => e.preventDefault()
    button.onclick = () => {
      const start = view.posAtDOM(button)
      const range = latest(view, this.refresh).find(r => r.start === start)
      if (!range) return
      if (foldedStarts(view.state).has(range.from)) view.dispatch({effects:unfoldEffect.of(range)})
      else collapse(view,[range])
    }
    return button
  }
}

// Map existing controls while typing. The debounced outline pass replaces
// these offsets with definitive ranges without re-parsing on every keystroke.
const outline = StateField.define({
  create:()=>({ranges:[], controls:Decoration.none, stale:true}),
  update(prev,tr) {
    const next = tr.effects.find(e=>e.is(setRanges))
    if (!next && tr.docChanged)
      return {...prev, stale:true, controls:prev.controls.map(tr.changes)}
    if (!next && (prev.stale || foldedRanges(tr.startState)===foldedRanges(tr.state))) return prev
    const {ranges,refresh} = next?.value || prev
    const folded = foldedStarts(tr.state)
    const controls = Decoration.set(ranges.map(r=>Decoration.widget({
      widget:new Arrow(r.title, folded.has(r.from), refresh), side:-1
    }).range(r.start)))
    return {ranges, refresh, controls, stale:false}
  },
  provide:f=>EditorView.decorations.from(f, value=>value.controls)
})

export function headingEffects(state, headings, refresh) {
  const ranges=headingRanges(state.doc,headings)
  const effects=[setRanges.of({ranges,refresh})]
  // If the section changed level, lost its heading, or gained a new peer,
  // stale folds must not keep unrelated content hidden.
  if (foldedRanges(state).size) {
    const ends=new Map(ranges.map(r=>[r.from,r.to]))
    foldedRanges(state).between(0,state.doc.length,(from,to)=>{
      if (ends.get(from)!==to && !codeFoldLines(state,from,to)) effects.push(unfoldEffect.of({from,to}))
    })
  }
  return effects
}

export function foldEditor(view, close, refresh) {
  const ranges=latest(view,refresh)
  if (close) return collapse(view,ranges)
  const folded=foldedStarts(view.state)
  const effects=ranges.filter(r=>folded.has(r.from)).map(r=>unfoldEffect.of(r))
  if (!effects.length) return false
  view.dispatch({effects})
  return true
}

export function headingSnapshot(state) {
  const ranges=state.field(outline).ranges, folded=foldedStarts(state)
  return ranges.filter(r=>folded.has(r.from)).map(r=>r.from)
}
export function restoreHeadings(view, positions) {
  const folded=new Set(positions)
  collapse(view,view.state.field(outline).ranges.filter(r=>folded.has(r.from)))
}

export function headingFolding(refresh) {
  return [
    Prec.high(codeFolding({
      preparePlaceholder:(state,{from,to})=>codeFoldLines(state,from,to),
      placeholderDOM(view, onclick, codeLines) {
        const button=document.createElement('button')
        button.type='button'
        button.className=codeLines ? 'code-folded' : 'heading-folded'
        button.title=codeLines ? '显示 '+codeLines+' 行代码' : '展开本节'
        button.setAttribute('aria-label',button.title)
        button.onmousedown=e=>e.preventDefault()
        button.onclick=onclick
        return button
      }
    })),
    outline,
    // CodeMirror unfolds a selection *inside* a range. Also cover a search
    // match or a navigation command ending on the last hidden character.
    EditorState.transactionExtender.of(tr=>{
      if (!tr.selection || tr.docChanged || !foldedRanges(tr.startState).size) return null
      const pos=tr.selection.main.head, effects=[]
      foldedRanges(tr.startState).between(pos,pos,(from,to)=>{
        if (pos===to) effects.push(unfoldEffect.of({from,to}))
      })
      // Outline and inline TOC jumps both explicitly scroll to the heading.
      // Open the target section as well as any collapsed parents.
      if (tr.effects.length && tr.selection.main.empty && !tr.effects.some(e=>e.is(foldEffect))) {
        const item=tr.startState.field(outline).ranges.find(r=>r.start===pos)
        if (item) effects.push(unfoldEffect.of(item))
      }
      return effects.length ? {effects} : null
    }),
    keymap.of([
      {key:'Mod-Alt-[',run:view=>foldEditor(view,true,refresh)},
      {key:'Mod-Alt-]',run:view=>foldEditor(view,false,refresh)}
    ])
  ]
}

// Reader controls are UI only. They are never part of the rendered HTML
// string and the hiding rule is scoped to screen media, not printed pages.
const readers = new WeakMap()
const level = el => /^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1]) : 0

function paint(article) {
  const {buttons, closed, changed} = readers.get(article)
  let parent = 0
  for (const child of article.children) {
    const rank=level(child)
    if (rank && rank<=parent) parent=0
    child.classList.toggle('section-hidden',!!parent)
    const button=buttons.get(child)
    if (button) {
      const collapsed=closed.has(child.id)
      label(button,child.textContent,collapsed)
      if (!parent && collapsed) parent=rank
    }
  }
  changed?.()
}

export function bindReaderFolding(article, current=()=>article, changed) {
  const rebuild=()=>{
    const doc=current()
    if (!doc) return
    const buttons=new Map(), closed=doc.closedHeadings ??= new Set()
    readers.set(article,{buttons,closed,changed})
    for (const child of article.children) {
      const rank=level(child), next=child.nextElementSibling
      if (!rank || !next || (level(next) && level(next)<=rank)) continue
      const button=control()
      buttons.set(child,button)
      button.onclick=()=>{
        if (closed.has(child.id)) closed.delete(child.id)
        else closed.add(child.id)
        paint(article)
      }
      child.prepend(button)
    }
    paint(article)
  }
  new MutationObserver(rebuild).observe(article,{childList:true})
  rebuild()
}

function lastBefore(items,previous) {
  let lo=0, hi=items.length
  while (lo<hi) {
    const mid=(lo+hi)>>>1
    if (previous(items[mid])) lo=mid+1
    else hi=mid
  }
  return lo-1
}

export const headingAt=(headings,line)=>Math.max(0,lastBefore(headings,h=>h.line<=line))

// Index visibility only when content or folds change. Read the actual
// positions during binary search: late image loads and zoom move the text.
export function readerIndex(reader,article,headings) {
  let entries
  return {
    invalidate(){entries=null},
    line(){
      if (!entries) {
        const lines=new Map(headings().map(h=>['section-'+h.id,h.line]))
        entries=[]
        for (const el of article.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
          if (lines.has(el.id) && el.getClientRects().length) entries.push({el,line:lines.get(el.id)})
        }
      }
      const top=reader.getBoundingClientRect().top+60
      return entries[lastBefore(entries,e=>e.el.getBoundingClientRect().top<=top)]?.line || 1
    }
  }
}

export function foldReader(article,close) {
  const state=readers.get(article)
  if (!state) return
  state.closed.clear()
  if (close) for (const h of state.buttons.keys()) state.closed.add(h.id)
  paint(article)
}

export function revealInReader(article,target) {
  if (!target || !article.contains(target)) return null
  const state=readers.get(article)
  if (state?.closed.size) {
    let child=target
    while (child.parentElement!==article) child=child.parentElement
    let depth=level(child) || 7
    state.closed.delete(child.id)
    for (let sibling=child.previousElementSibling; sibling; sibling=sibling.previousElementSibling) {
      const rank=level(sibling)
      if (rank && rank<depth) {
        state.closed.delete(sibling.id)
        depth=rank
      }
    }
    paint(article)
  }
  return target
}
