import { Decoration, ViewPlugin, WidgetType } from '@codemirror/view'
import { isolateHistory } from '@codemirror/commands'
import { ensureSyntaxTree, syntaxTree, foldEffect, unfoldEffect, foldedRanges } from '@codemirror/language'
import { frontMatterLines } from './blocks.js'
import { copyCode, codeLanguages, codeFoldButton, languageName } from './syntax.js'

// Resolve positions again when handling widget events. Edits above a block
// can move it while CodeMirror keeps the same DOM and event listeners.
function fenceAt(tree, pos) {
  for (let n=tree?.resolve(pos,-1); n; n=n.parent) {
    if (n.name==='FencedCode') return n
  }
}

function describe(doc, node) {
  const start=doc.lineAt(node.from), end=doc.lineAt(node.to)
  const closed=node.lastChild?.name==='CodeMark' && node.lastChild.from>start.to
  const info=node.getChild('CodeInfo')
  const from=info?.from ?? start.to
  const word=info ? doc.sliceString(from,info.to).split(/\s/,1)[0] : ''
  return {start, end, closed, lines:end.number-start.number-Number(closed), word,
    language:languageName(word), from, to:from+word.length}
}

export function setCodeLanguage(view, pos, language) {
  const {state}=view
  if (state.readOnly || !codeLanguages.includes(language)) return false
  const node=fenceAt(syntaxTree(state),pos)
  if (!node) return false
  const {from,to,word}=describe(state.doc,node)
  if (word===language) return false
  view.dispatch({changes:{from,to,insert:language}, userEvent:'input.format', annotations:isolateHistory.of('full')})
  return true
}

export function codeNewline(view) {
  const {state}=view, {doc,selection}=state
  if (state.readOnly || view.compositionStarted || selection.ranges.length!==1 || !selection.main.empty) return false
  const pos=selection.main.head
  const node=fenceAt(ensureSyntaxTree(state,pos,12),pos)
  if (!node) return false
  const {start,end,closed,language}=describe(doc,node), line=doc.lineAt(pos)
  if ((closed && line.number===end.number) || line.number<=frontMatterLines(doc)) return false
  if (line.number===start.number) {
    if (pos!==start.to || start.from===node.from) return false
    // Continue a nested list or quote without creating a new list item.
    const indent=doc.sliceString(start.from,node.from).replace(/[^>\t ]/g,' ')
    view.dispatch({changes:{from:pos,insert:'\n'+indent},selection:{anchor:pos+indent.length+1},
      userEvent:'input.type',annotations:isolateHistory.of('full'),scrollIntoView:true})
    return true
  }
  const before=doc.sliceString(line.from,pos), after=doc.sliceString(pos,line.to)
  // Preserve Markdown quote prefixes only when this fence is in a quote.
  const quotes=(doc.sliceString(start.from,node.from).match(/>/g) || []).length
  let offset=0
  for (let i=0;i<quotes;i++) {
    const mark=/^[ \t]*> ?/.exec(before.slice(offset))
    if (!mark) return false
    offset+=mark[0].length
  }
  const white=/^[\t ]*/.exec(before.slice(offset))[0]
  const base='\n'+before.slice(0,offset)+white
  const python=/^(py|python|python3)$/.test(language)
  const opener=before.trimEnd().at(-1)
  const closer=({'(':')','[':']','{':'}'})[opener]
  const deepen=closer || (python && /:\s*(?:#.*)?$/.test(before))
  const step=white.includes('\t') ? '\t' : python ? '    ' : '  '
  const first=base+(deepen ? step : '')
  const pair=closer && after.trimStart().startsWith(closer)
  const to=pair ? pos+after.length-after.trimStart().length : pos
  view.dispatch({changes:{from:pos,to,insert:first+(pair ? base : '')},selection:{anchor:pos+first.length},
    userEvent:'input.type',annotations:isolateHistory.of('full'),scrollIntoView:true})
  return true
}

// A code fold includes both the body and the closing fence. An unfinished
// block is always shown so it cannot silently hide the rest of a document.
export function codeFoldLines(state, from, to, tree=syntaxTree(state)) {
  const node=fenceAt(tree,from)
  if (!node || node.to!==to) return 0
  const {start,closed,lines}=describe(state.doc,node)
  return closed && start.to===from && start.number>frontMatterLines(state.doc) ? lines : 0
}

export function codeFolds(state) {
  const saved=[]
  foldedRanges(state).between(0,state.doc.length,(from,to)=>{
    if (codeFoldLines(state,from,to)) saved.push({from,to})
  })
  return saved
}

export function restoreCodeFolds(view, ranges) {
  const {state}=view
  if (!Array.isArray(ranges) || !ranges.length) return
  const valid=ranges.filter(r=>Number.isInteger(r?.from) && r.from>=0 && Number.isInteger(r.to) &&
    r.from<r.to && r.to<=state.doc.length)
  const last=valid.reduce((max,r)=>Math.max(max,r.to),0)
  const tree=ensureSyntaxTree(state,last,100) || syntaxTree(state)
  const effects=valid.filter(r=>codeFoldLines(state,r.from,r.to,tree)).map(r=>foldEffect.of(r))
  if (effects.length) view.dispatch({effects})
}

function isFolded(state, pos) {
  let folded=false
  foldedRanges(state).between(pos,pos,from=>{ if (from===pos) folded=true })
  return folded
}

class CodeTools extends WidgetType {
  constructor(word, lines, closed, folded) {
    super()
    Object.assign(this,{word,lines,closed,folded})
  }
  eq(other) {
    return this.word===other.word && this.lines===other.lines && this.closed===other.closed && this.folded===other.folded
  }
  toDOM(view) {
    const tools=document.createElement('span')
    tools.className='code-tools'
    const position=()=>view.state.doc.lineAt(view.posAtDOM(tools)).to
    const select=document.createElement('select')
    select.className='code-language'
    select.title='切换代码语言'
    select.setAttribute('aria-label',select.title)
    select.disabled=view.state.readOnly
    // Labels are native control metadata, never extra text in the source.
    const options=codeLanguages.includes(this.word) ? codeLanguages : [this.word,...codeLanguages]
    for (const language of options) {
      const option=document.createElement('option')
      option.label=language==='text' ? '纯文本' : language || '选择语言'
      option.value=language
      select.append(option)
    }
    select.value=this.word
    select.onchange=()=>{
      setCodeLanguage(view,position(),select.value)
      view.focus()
    }
    tools.append(select)
    if (this.closed && this.lines) {
      const button=codeFoldButton(this.folded,this.lines)
      button.onclick=()=>{
        const from=position(), node=fenceAt(syntaxTree(view.state),from)
        if (!node || !codeFoldLines(view.state,from,node.to)) return
        const to=node.to, folded=isFolded(view.state,from)
        const inside=view.state.selection.ranges.some(r=>r.to>from && r.from<=to)
        view.dispatch({effects:(folded ? unfoldEffect : foldEffect).of({from,to}),
          selection:!folded && inside ? {anchor:from} : undefined})
      }
      tools.append(button)
    }
    if (this.lines) {
      const button=document.createElement('button')
      button.type='button'
      button.className='copy-code'
      button.setAttribute('aria-label','复制代码')
      button.onclick=()=>{
        const node=fenceAt(syntaxTree(view.state),position())
        if (!node) return
        const text=node.getChildren('CodeText').map(part=>view.state.sliceDoc(part.from,part.to)).join('')
        copyCode(button,text)
      }
      tools.append(button)
    }
    tools.onmousedown=e=>{ if (e.target.closest('button')) e.preventDefault() }
    return tools
  }
}

// Work only on visible lines, including when the viewport starts halfway
// through a long code block. Line numbers are CSS labels, not text widgets.
function controls(view) {
  const {state}=view, {doc}=state, tree=syntaxTree(state)
  const ranges=[], meta=frontMatterLines(doc)
  let last=-1
  for (const {from,to} of view.visibleRanges) {
    const first=doc.lineAt(from).number, limit=doc.lineAt(to).number
    tree.iterate({from,to,enter(ref) {
      if (ref.name!=='FencedCode') return
      const {start,word,lines,closed}=describe(doc,ref.node)
      if (start.number<=meta) return false
      if (start.number>=first && start.number>last) {
        const widget=new CodeTools(word,lines,closed,isFolded(state,start.to))
        ranges.push(Decoration.line({class:'code-header'}).range(start.from))
        ranges.push(Decoration.widget({widget,side:-1}).range(start.from))
      }
      const min=Math.max(first,start.number+1,last+1)
      for (let i=min;i<=Math.min(start.number+lines,limit);i++) {
        ranges.push(Decoration.line({attributes:{'data-code-line':String(i-start.number),
          style:'--digits:'+String(lines).length}}).range(doc.line(i).from))
      }
      return false
    }})
    last=limit
  }
  return Decoration.set(ranges,true)
}

export const codeControls=ViewPlugin.fromClass(class {
  constructor(view) { this.decorations=controls(view) }
  update(update) {
    if (update.viewportChanged || update.docChanged || syntaxTree(update.state)!==syntaxTree(update.startState) ||
      foldedRanges(update.state)!==foldedRanges(update.startState)) this.decorations=controls(update.view)
  }
},{decorations:plugin=>plugin.decorations})
