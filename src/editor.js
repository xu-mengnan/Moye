import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, keymap, placeholder, highlightActiveLine } from '@codemirror/view'
import { history, historyKeymap, defaultKeymap, indentWithTab, undo, redo, undoDepth, redoDepth, isolateHistory } from '@codemirror/commands'
import { markdown, insertNewlineContinueMarkupCommand, deleteMarkupBackward } from '@codemirror/lang-markdown'
import { syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language'
import { GFM } from '@lezer/markdown'
import { search, searchKeymap, openSearchPanel, closeSearchPanel } from '@codemirror/search'
import { livePreview, mathLanguage, previewField, updatePreview } from './live.js'
import { inlineLanguage } from './inline-marks.js'
import { completionExtension, openCompletions } from './completions.js'
import { headingEffects, headingFolding, foldEditor } from './folding.js'
import { editTableAt } from './table.js'
import { codeControls, codeNewline } from './code-blocks.js'

const display = new Compartment()
const phrases = {
  Find:'查找', Replace:'替换为', next:'下一个', previous:'上一个', all:'全选匹配项',
  'match case':'区分大小写', regexp:'正则', 'by word':'全词',
  replace:'替换', 'replace all':'全部替换', close:'关闭', 'Go to line':'跳转到行', go:'跳转'
}
export const marks = {bold:'**', italic:'*', strike:'~~', code:'`'}
const prefix = /^(\s*)(#{1,6}\s+|>\s?|[-+*] (?:\[[ xX]\] )?|\d+[.)] )?/
const markers = {ul:'- ', task:'- [ ] ', quote:'> ', ol:'1. '}

export function createEditor(parent, render, imageSrc, changed, position, refresh) {
  const style = mode => mode === 'source'
    ? [syntaxHighlighting(defaultHighlightStyle),highlightActiveLine()]
    : livePreview(render,imageSrc)
  const makeState = (doc, mode) => EditorState.create({
    doc,
    extensions:[
      history(), EditorView.lineWrapping, EditorState.tabSize.of(4),
      EditorView.contentAttributes.of({'aria-label':'Markdown 编辑区',autocorrect:'off',spellcheck:'false'}),
      previewField, completionExtension, headingFolding(refresh), codeControls,
      markdown({extensions:[GFM, mathLanguage, inlineLanguage], addKeymap:false, completeHTMLTags:false}),
      keymap.of([
        {key:'Enter',run:codeNewline},
        {key:'Enter',run:insertNewlineContinueMarkupCommand({nonTightLists:false})},
        {key:'Backspace',run:deleteMarkupBackward},
        ...historyKeymap,...searchKeymap,indentWithTab,...defaultKeymap
      ]),
      search({top:true}),EditorState.phrases.of(phrases),
      placeholder('开始写作…'),display.of(style(mode)),
      EditorView.updateListener.of(update => {
        if (update.docChanged) changed(update.state.doc.toString(),update)
        if (update.docChanged || update.selectionSet) position()
      })
    ]
  })
  const view = new EditorView({parent, state:makeState('', 'live')})
  function setStyle(mode) {view.dispatch({effects:display.reconfigure(style(mode))})}
  function load(doc, mode) {
    view.contentDOM.blur()
    view.setState(doc.state || makeState(doc.text,mode))
    doc.state = null
    closeSearchPanel(view)
    setStyle(mode)
    view.scrollDOM.scrollTop = doc.top || 0
  }
  function saveView(doc) {
    closeSearchPanel(view)
    view.contentDOM.blur()
    doc.state = view.state
    doc.top = view.scrollDOM.scrollTop
  }
  function replace(insert, start=insert.length, end=start, from, to, userEvent='input.format') {
    const r = view.state.selection.main
    from ??= r.from
    to ??= r.to
    view.dispatch({
      changes:{from,to,insert}, selection:{anchor:from+start,head:from+end},
      userEvent, annotations:isolateHistory.of('full'), scrollIntoView:true
    })
    view.focus()
  }
  function block(text, start, end) {
    const {doc,selection:{main:r}} = view.state
    const before = doc.sliceString(Math.max(0,r.from-2),r.from)
    const after = doc.sliceString(r.to,r.to+2)
    const left = !r.from || before === '\n\n' ? '' : before.endsWith('\n') ? '\n' : '\n\n'
    const right = after === '\n\n' ? '' : after.startsWith('\n') ? '\n' : '\n\n'
    const insert = left + text + right
    if (start == null) replace(insert)
    else replace(insert,left.length+start,left.length+(end ?? start))
  }
  function format(action) {
    const {doc, selection:{main:r}} = view.state
    const {from,to} = r, text = doc.sliceString(from,to)
    if (action === 'undo' || action === 'redo') {
      const run = action === 'undo' ? undo : redo
      run(view)
      view.focus()
    } else if (marks[action]) {
      const m = marks[action], len = m.length
      if (from >= len && doc.sliceString(from-len,from) === m && doc.sliceString(to,to+len) === m)
        replace(text,0,text.length,from-len,to+len)
      else if (text.length >= 2*len && text.startsWith(m) && text.endsWith(m))
        replace(text.slice(len,-len),0,text.length-2*len)
      else replace(m+text+m,len,text.length+len)
    } else if (action === 'block') {
      const fence = '`'.repeat(Math.max(3,...Array.from(text.matchAll(/`+/g),x => x[0].length+1)))
      block(fence+'\n'+text+'\n'+fence,fence.length+1,fence.length+1+text.length)
    } else if (action === 'table') {
      block('| 第一列 | 第二列 | 第三列 |\n| --- | --- | --- |\n| 内容 | 内容 | 内容 |\n| 内容 | 内容 | 内容 |',2,5)
      if (view.dom.classList.contains('moye-live')) editTableAt(view,view.state.selection.main.from)
    } else if (action === 'rule') block('---')
    else if (/^h[0-6]$/.test(action) || markers[action]) {
      const a = doc.lineAt(from), b = doc.lineAt(Math.max(from,to-1))
      const lines = doc.sliceString(a.from,b.to).split('\n')
      const matches = lines.map(l => l.match(prefix))
      const isHeading = action[0]==='h'
      const same = x => action==='ol' ? /^\d/.test(x) : action==='task' ? /^[-+*] \[/.test(x) : action==='ul' ? /^[-+*] $/.test(x) : x===markers[action]
      const remove = !isHeading && matches.every(m => same(m[2] || ''))
      const formatted = lines.map((line,i) => {
        const add = remove || action==='h0' ? '' : isHeading ? '#'.repeat(+action[1])+' ' : action==='ol' ? i+1+'. ' : markers[action]
        return matches[i][1] + add + line.slice(matches[i][0].length)
      }).join('\n')
      const pos = Math.max(0,from-a.from+formatted.length-lines[0].length)
      if (r.empty) replace(formatted,pos,pos,a.from,b.to)
      else replace(formatted,0,formatted.length,a.from,b.to)
    }
  }
  function jump(n) {
    const doc = view.state.doc, line = doc.line(Math.min(doc.lines,n))
    view.contentDOM.blur()
    view.dispatch({selection:{anchor:line.from},effects:EditorView.scrollIntoView(line.from,{y:'start',yMargin:28})})
  }
  function info() {
    const {doc, selection:{main:r}} = view.state
    const line = doc.lineAt(r.head)
    return {line:line.number,col:r.head-line.from+1, length:r.to-r.from,
      heading:line.text.match(/^(#{1,6})\s/)?.[1].length || 0,
      undo:undoDepth(view.state),redo:redoDepth(view.state)}
  }
  function setPreview(info, headings=info.headings) {
    const prev=view.state.field(previewField)
    const effects=headingEffects(view.state,info.sections ?? headings,refresh)
    if (info.toc.length || info.notes.size || prev?.toc.length || prev?.notes.size)
      effects.push(updatePreview.of(info))
    view.dispatch({effects})
  }
  return {view, load,saveView,setStyle,replace,block,format,info,jump,setPreview,
    foldAll:close=>foldEditor(view,close,refresh),
    complete:()=>openCompletions(view),find:() => openSearchPanel(view),
    selected:() => view.state.sliceDoc(view.state.selection.main.from,view.state.selection.main.to)}
}
