import { StateField, StateEffect } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, WidgetType } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { frontMatterLines, alertType, tocPattern } from './blocks.js'
import { formula } from './math.js'
import { copyCode, highlightRanges, languageName } from './syntax.js'
import { paintDiagrams } from './diagrams.js'
import { Table } from './table.js'

export { mathLanguage } from './math.js'

// All edits go through CodeMirror. Widgets are projections of the Markdown,
// never an editable copy of it. Resolve positions on click: edits above a
// reused widget can change its document offset without changing its DOM.
function editAt(view, element, offset) {
  const anchor = view.posAtDOM(element) + offset
  view.dispatch({ selection: { anchor }, scrollIntoView: true })
  view.focus()
}

// Reuse the same debounced markdown-it analysis as the outline. This keeps
// chapter names and footnote numbers stable across viewport boundaries.
export const updatePreview = StateEffect.define()
export const previewField = StateField.define({
  create:()=>null,
  update(value,tr) {
    for (const effect of tr.effects) if (effect.is(updatePreview)) return effect.value
    return value
  }
})

function jumpTo(view,number) {
  if (number<1 || number>view.state.doc.lines) return
  const anchor=view.state.doc.line(number).from
  view.dispatch({selection:{anchor},effects:EditorView.scrollIntoView(anchor,{y:'start',yMargin:28})})
  view.focus()
}

class Contents extends WidgetType {
  constructor(headings) {super();this.headings=headings}
  eq(other) {return this.headings===other.headings}
  toDOM(view) {
    const box=document.createElement('div')
    box.className='prose live-toc'
    const nav=document.createElement('nav')
    nav.className='md-toc'
    nav.setAttribute('aria-label','目录')
    const label=document.createElement('strong')
    label.textContent=this.headings.length ? '目录' : '目录 · 添加标题后自动生成'
    label.title='点击编辑目录标记'
    nav.append(label)
    const min=this.headings.reduce((v,h)=>Math.min(v,h.level),6)
    for(const h of this.headings) {
      const item=document.createElement('button')
      item.type='button'
      item.style.setProperty('--depth', h.level-min)
      item.textContent=h.title
      item.onclick=()=>jumpTo(view,h.line)
      nav.append(item)
    }
    box.append(nav)
    box.onmousedown=e=>e.preventDefault()
    box.onclick=e=>{if (!e.target.closest('button')) editAt(view,box,1)}
    return box
  }
}

class Footnote extends WidgetType {
  constructor(note) {super();this.note=note}
  eq(other) {return this.note===other.note}
  toDOM(view) {
    const el=document.createElement('button')
    el.className='live-note'
    el.type='button'
    el.textContent='['+this.note.number+']'
    el.title=this.note.content.slice(0,300)
    el.setAttribute('aria-label','跳到脚注 '+this.note.number)
    el.onmousedown=e=>e.preventDefault()
    el.onclick=()=>jumpTo(view,this.note.line)
    return el
  }
}

class Check extends WidgetType {
  constructor(checked) { super(); this.checked = checked }
  eq(other) { return other.checked === this.checked }
  toDOM(view) {
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.className = 'live-check'
    box.checked = this.checked
    box.disabled = view.state.readOnly
    box.setAttribute('aria-label', '切换任务完成状态')
    box.addEventListener('mousedown', event => event.preventDefault())
    box.addEventListener('change', () => {
      const from = view.posAtDOM(box)
      if (view.state.readOnly || !/^\[[ xX]\]$/.test(view.state.sliceDoc(from, from + 3))) return
      view.dispatch({
        changes: { from: from + 1, to: from + 2, insert: box.checked ? 'x' : ' ' },
        userEvent: 'input.toggle'
      })
    })
    return box
  }
}

class SymbolWidget extends WidgetType {
  constructor(name, text = '') { super(); this.name = name; this.text = text }
  eq(other) { return other.name === this.name && other.text === this.text }
  toDOM() {
    const element = document.createElement('span')
    element.className = this.name
    element.textContent = this.text
    return element
  }
  ignoreEvent() { return false }
}

class Copy extends WidgetType {
  constructor(code) { super(); this.code = code }
  eq(other) { return this.code === other.code }
  toDOM() {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'copy-code'
    button.textContent = '复制代码'
    button.addEventListener('mousedown', event => event.preventDefault())
    button.addEventListener('click', () => copyCode(button, this.code))
    return button
  }
}

class Preview extends WidgetType {
  constructor(md, render, block) { super(); Object.assign(this, {md, render, block}) }
  eq(other) { return this.md === other.md && this.block === other.block }
  toDOM(view) {
    const box = document.createElement(this.block ? 'div' : 'span')
    box.className = 'prose live-preview'
    const math = this.md.startsWith('$')
    box.title = math ? '点击编辑公式' : '点击编辑图表'
    if (math) {
      const html = formula(this.md)
      if (html) box.innerHTML = html
      else box.textContent = this.md
    } else {
      box.innerHTML = this.render(this.md)
      paintDiagrams(box, () => view.requestMeasure())
    }
    box.addEventListener('mousedown', event => event.preventDefault())
    box.addEventListener('click', () => editAt(view, box, math ? 1 : this.md.indexOf('\n') + 1))
    return box
  }
}

class Picture extends WidgetType {
  constructor(url, alt, imageSrc) { super(); Object.assign(this, { url, alt, imageSrc }) }
  eq(other) { return other.url === this.url && other.alt === this.alt }
  get estimatedHeight() { return 190 }
  toDOM(view) {
    const frame = document.createElement('div')
    frame.className = 'live-picture'
    frame.title = '点击编辑图片'
    frame.addEventListener('mousedown', event => event.preventDefault())
    frame.addEventListener('click', () => editAt(view, frame, 2))
    const unavailable = () => {
      frame.textContent = this.alt ? '图片 · ' + this.alt : '图片未载入'
      frame.classList.add('live-missing')
      if (frame.isConnected) view.requestMeasure()
    }
    const src = this.imageSrc(this.url)
    if (!src) unavailable()
    else {
      const image = document.createElement('img')
      image.className = 'live-image' + (this.url === 'moye://mountains' ? ' is-cover' : '')
      image.alt = this.alt
      image.draggable = false
      image.referrerPolicy = 'no-referrer'
      image.onload = () => { if (image.isConnected) view.requestMeasure() }
      image.onerror = unavailable
      image.src = src
      frame.append(image)
    }
    return frame
  }
}

function externalUrl(url) {
  if (/^www\./i.test(url)) url = 'https://' + url
  else if (/^[^\s:@/]+@[^\s:@/]+$/.test(url)) url = 'mailto:' + url
  if (!/^(?:https?:\/\/|mailto:)/i.test(url)) return ''
  try { return new URL(url).href } catch { return '' }
}

const inline = {
  Emphasis: 'live-em', StrongEmphasis: 'live-strong',
  Strikethrough: 'live-strike', InlineCode: 'live-code',
  Highlight: 'live-highlight', Superscript:'live-sup', Subscript:'live-sub'
}
const bullet = new SymbolWidget('live-bullet', '•')
const rule = new SymbolWidget('live-rule')

// Build only a window around the viewport on long documents. Block widgets
// and replacements spanning newlines must be supplied via a StateField.
function decorate(state, first, last, render, imageSrc) {
  const doc = state.doc, tree = syntaxTree(state)
  const from = doc.line(first).from, to = doc.line(last).to
  const ranges = [], atoms = []
  const text = n => doc.sliceString(n.from, n.to)
  const line = (pos, cls) => ranges.push(Decoration.line({ class: cls }).range(pos))
  function mark(a, b, cls, attributes) {
    if (a < b) ranges.push(Decoration.mark({ class: cls, attributes }).range(a, b))
  }
  function hide(a, b, widget, block = false) {
    if (a >= b) return
    mark(a, b, 'live-md')
    ranges.push(Decoration.replace({ widget, block, preview: true }).range(a, b))
  }
  function link(a, b, url) {
    const target = externalUrl(url)
    mark(a, b, 'live-link', target ? { 'data-live-link': target, title: 'Ctrl / ⌘ + 单击打开链接' } : {})
  }
  function lines(a, b, cls) {
    const begin = doc.lineAt(a).number, end = doc.lineAt(b).number
    for (let i = Math.max(first, begin); i <= Math.min(last, end); i++) {
      line(doc.line(i).from, cls + (i === begin ? ' live-first' : '') + (i === end ? ' live-last' : ''))
    }
  }
  const preview=state.field(previewField,false)
  const metaLines=frontMatterLines(doc)
  const metaEnd=metaLines ? doc.line(metaLines).to : -1
  if (metaLines && first<=metaLines) {
    lines(0,metaEnd,'live-fenced live-yaml')
    for(let i=first;i<=Math.min(last,metaLines);i++) {
      const row=doc.line(i), key=/^[^#:\s][^:]*:(?=\s|$)/.exec(row.text)
      if (key) mark(row.from,row.from+key[0].length,'hljs-attr')
    }
  }
  const tocStarts=new Set()
  for(const number of preview?.toc || []) {
    if(number<first || number>last) continue
    const row=doc.line(number)
    if (tocPattern.test(row.text)) {
      tocStarts.add(row.from)
      hide(row.from,row.to,new Contents(preview.headings),true)
    }
  }
  tree.iterate({ from, to, enter(node) {
    const { name, from: a, to: b } = node
    if (name!=='Document' && b<=metaEnd) return false
    if (name!=='Document' && tocStarts.size && tocStarts.has(doc.lineAt(a).from) && b<=doc.lineAt(a).to) return false
    if (name.startsWith('ATXHeading') || name.startsWith('SetextHeading')) {
      line(doc.lineAt(a).from, 'live-title live-h' + name.slice(-1))
    } else if (name === 'HeaderMark') {
      const s = doc.lineAt(a)
      if (node.node.parent.name.startsWith('Setext')) line(s.from, 'live-setext')
      hide(a, s.from === a && b < s.to ? b + 1 : b)
    } else if (inline[name]) {
      const n = node.node
      mark(n.firstChild.to, n.lastChild.from, inline[name])
    } else if (name === 'EmphasisMark' || name === 'StrikethroughMark' || name === 'InlineMark' || name === 'CodeMark') {
      hide(a, b)
    } else if (name === 'Escape') {
      hide(a, a + 1)
    } else if (name === 'Blockquote') {
      const firstLine=doc.lineAt(a)
      const marker=/^>[ \t]*/.exec(doc.sliceString(a,firstLine.to))
      const kind=marker && alertType(doc.sliceString(a+marker[0].length,firstLine.to).trimEnd())
      lines(a,b,kind ? 'live-quote md-alert alert-'+kind.name : 'live-quote')
      if (kind) hide(a+marker[0].length,firstLine.to,new SymbolWidget('alert-title',kind.title))
    } else if (name === 'QuoteMark') {
      hide(a, b + (doc.sliceString(b, b + 1) === ' ' ? 1 : 0))
    } else if (name === 'ListMark') {
      const after = node.node.nextSibling
      if (after?.name === 'Task') hide(a, after.from)
      else if (b === a + 1) hide(a, b, bullet)
      else mark(a, b, 'live-number')
    } else if (name === 'TaskMarker') {
      const checked = text(node)[1] !== ' '
      hide(a, b, new Check(checked))
      if (checked) mark(b, node.node.parent.to, 'live-done')
    } else if (name === 'Math') {
      const md = text(node)
      const block = md.startsWith('$$') && a === doc.lineAt(a).from && b === doc.lineAt(b).to
      hide(a, b, new Preview(md, render, block), block)
      return false
    } else if (name === 'HorizontalRule') {
      hide(a, b, rule)
    } else if (name === 'FencedCode' || name === 'CodeBlock') {
      lines(a, b, 'live-fenced')
      if (name === 'FencedCode') {
        const info = node.node.getChild('CodeInfo')
        const lang = info ? languageName(text(info)) : ''
        const body = node.node.getChild('CodeText')
        const start = doc.lineAt(a)
        if (lang === 'mermaid' && body && a === start.from && doc.lineAt(b).to === b &&
            node.node.lastChild.name === 'CodeMark') {
          hide(a, b, new Preview(text(node), render, true), true)
          return false
        }
        if (body) {
          const code = text(body)
          highlightRanges(code, lang, (left, right, cls) => mark(body.from + left, body.from + right, cls))
          ranges.push(Decoration.widget({widget:new Copy(code), side:1}).range(start.to))
        }
        for (let n = node.node.firstChild; n; n = n.nextSibling) {
          if (n.name === 'CodeMark') {
            line(doc.lineAt(n.from).from, 'live-fence-edge')
            hide(n.from, n.to)
          } else if (n.name === 'CodeInfo') mark(n.from, n.to, 'live-language')
        }
      }
      return false
    } else if (name === 'Table') {
      lines(a, b, 'live-table-source')
      if (doc.lineAt(a).from === a && doc.lineAt(b).to === b)
        hide(a, b, new Table(text(node), render), true)
      return false
    } else if (name==='LinkReference' || (name==='Link' && !node.node.getChild('URL'))) {
      const label=/^\[\^([^\s[\]\\]{1,256})\]/.exec(doc.sliceString(a,Math.min(b,a+259)))
      const note=label && preview?.notes.get(label[1])
      if (note?.number) {
        const row=doc.lineAt(a)
        if (row.number===note.line && doc.sliceString(a+label[0].length,a+label[0].length+1)===':') {
          hide(a,a+label[0].length+1,new SymbolWidget('live-note-label','['+note.number+'] '))
        } else if (name==='Link' && label[0].length===b-a) hide(a,b,new Footnote(note))
      }
      return false
    } else if (name === 'Image' || name === 'Link') {
      const n = node.node, destination = n.getChild('URL')
      if (!destination) return false
      const url = text(destination).replace(/^<(.+)>$/, '$1').replace(/\\([() ])/g, '$1')
      const [open, close] = n.getChildren('LinkMark')
      if (!close) return false
      if (name === 'Image') {
        if (a === doc.lineAt(a).from && b === doc.lineAt(b).to) {
          const alt = doc.sliceString(open.to, close.from)
          hide(a, b, new Picture(url, alt, imageSrc), true)
        }
        // Never expand a pasted picture into megabytes of visible Base64
        // when its line becomes active. Source mode still exposes every byte.
        if (url.length > 256 && /^data:image\//i.test(url)) {
          const widget = new SymbolWidget('live-data', '内嵌图片')
          const atom = Decoration.replace({ widget }).range(destination.from, destination.to)
          ranges.push(atom)
          atoms.push(atom)
        }
        return false
      }
      link(open.to, close.from, url)
      hide(a, open.to)
      hide(close.from, b)
    } else if (name === 'Autolink') {
      hide(a, a + 1)
      hide(b - 1, b)
    } else if (name === 'URL' && node.node.parent.name !== 'Link') {
      link(a, b, text(node))
    }
  } })
  return { first, last, tree, all: Decoration.set(ranges, true), atoms: Decoration.set(atoms, true) }
}

export function livePreview(render, imageSrc) {
  const focused = StateEffect.define(), windowChanged = StateEffect.define()
  function show(state, base, focus) {
    const { doc, selection: { main } } = state
    const start = focus ? doc.lineAt(main.from).from : -1
    const end = focus ? doc.lineAt(main.to).to : -1
    if (base.start === start && base.end === end) return base
    const visible = focus ? base.all.update({
      filterFrom: start, filterTo: end,
      filter: (a, b, decoration) => !decoration.spec.preview
    }) : base.all
    return { ...base, focus, start, end, visible }
  }
  const field = StateField.define({
    create(state) {
      return show(state, decorate(state, 1, Math.min(state.doc.lines, 500), render, imageSrc), false)
    },
    update(base, tr) {
      let { focus, first, last } = base
      for (const effect of tr.effects) {
        if (effect.is(focused)) focus = effect.value
        if (effect.is(windowChanged)) ({ first, last } = effect.value)
      }
      if (tr.docChanged || tr.effects.some(effect=>effect.is(updatePreview)) || first !== base.first || last !== base.last || base.tree !== syntaxTree(tr.state)) {
        const count = tr.state.doc.lines
        if (count <= 500) { first = 1; last = count }
        base = decorate(tr.state, Math.min(first, count), Math.min(last, count), render, imageSrc)
      }
      return show(tr.state, base, focus)
    },
    provide: field => [
      EditorView.decorations.from(field, value => value.visible),
      EditorView.atomicRanges.of(view => view.state.field(field).atoms)
    ]
  })
  const trackWindow = ViewPlugin.define(view => {
    let pending = false, destroyed = false
    function schedule() {
      if (pending) return
      pending = true
      queueMicrotask(() => {
        pending = false
        if (destroyed) return
        const { state, viewport, hasFocus } = view
        const { first, last, focus } = state.field(field)
        const effects = []
        if (focus !== hasFocus) effects.push(focused.of(hasFocus))
        if (state.doc.lines > 500) {
          const a = state.doc.lineAt(viewport.from).number, b = state.doc.lineAt(viewport.to).number
          if ((first > 1 && a < first + 50) || (last < state.doc.lines && b > last - 50)) {
            effects.push(windowChanged.of({
              first: Math.max(1, a - 180), last: Math.min(state.doc.lines, b + 180)
            }))
          }
        }
        if (effects.length) view.dispatch({ effects })
      })
    }
    schedule()
    return {
      update(update) { if (update.viewportChanged || update.docChanged) schedule() },
      destroy() { destroyed = true }
    }
  })
  return [
    field, trackWindow,
    EditorView.editorAttributes.of({ class: 'moye-live' }),
    EditorView.focusChangeEffect.of((state, focus) => focused.of(focus)),
    EditorView.domEventHandlers({
      mousedown(event) {
        if (event.button !== 0 || !(event.metaKey || event.ctrlKey)) return false
        const link = event.target.closest('[data-live-link]')
        if (!link) return false
        const url = externalUrl(link.dataset.liveLink)
        if (url) window.open(url, '_blank', 'noopener,noreferrer')
        return true
      }
    })
  ]
}
