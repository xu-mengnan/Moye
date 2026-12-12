import { autocompletion, acceptCompletion, closeCompletion, moveCompletionSelection,
  pickedCompletion, selectedCompletion, startCompletion } from '@codemirror/autocomplete'
import { isolateHistory } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
import { Prec } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { editTableAt } from './table.js'
import { alertType, frontMatterLines } from './blocks.js'

// A snippet has exactly one editable field. Its delimiters are never inserted.
function block(label, aliases, detail, template) {
  return {label, aliases, detail, template, block:true, apply}
}
function inline(label, aliases, delimiter, sample) {
  return {label, aliases, delimiter, detail:delimiter+'…'+delimiter, template:delimiter+'«'+sample+'»'+delimiter, apply}
}

const commands = [
  block('文内目录', 'toc contents 大纲', '[TOC]', '[TOC]\n\n«»'),
  block('表格','table','| … | … |','| «第一列» | 第二列 |\n| --- | --- |\n| 内容 | 内容 |'),
  block('代码块','code fence','```','```«js»\n\n```'),
  block('任务列表','task todo checkbox 复选框','- [ ]','- [ ] «待办事项»'),
  {label:'脚注', aliases:'footnote fn', detail:'[^1]', apply:insertFootnote},
  inline('文本高亮','highlight mark 标记','==','重点'),
  inline('上标','sup superscript','^','2'),
  inline('下标','sub subscript','~','2'),
  block('数学公式','math latex katex equation 块公式','$$ … $$','$$\n«E = mc^2»\n$$'),
  inline('行内公式','inline-math 数学 latex katex','$','x^2'),
  block('Mermaid 流程图','mermaid diagram flowchart 图表','```mermaid',
    '```mermaid\nflowchart LR\n  A[«开始»] --> B[结束]\n```'),
  ...['NOTE','TIP','IMPORTANT','WARNING','CAUTION'].map(name=>{
    const detail='[!'+name+']'
    return block(alertType(detail).title+'块', name.toLowerCase()+' alert', detail, '> '+detail+'\n> «内容»')
  }),
  {...block('YAML 头信息','yaml frontmatter 元数据','---','---\ntitle: «文档标题»\n---'),firstOnly:true},
  ...Array.from('一二三四五六', (n,i)=>block(n+'级标题','h'+(i+1)+' heading 标题'+(i+1),
    '#'.repeat(i+1), '#'.repeat(i+1)+' «标题»')),
  block('引用','quote blockquote','>','> «引用内容»'),
  block('无序列表','ul list bullet','-','- «列表项»'),
  block('有序列表','ol list numbered','1.','1. «列表项»'),
  inline('加粗','bold strong','**','加粗文字'),
  inline('斜体','italic emphasis','*','斜体文字'),
  inline('删除线','strike strikethrough','~~','删除文字'),
  inline('行内代码','inline-code','`','code')
]

const fenceLanguages = [
  ['javascript','js'], ['typescript','ts'], ['python','py'], ['java'], ['c'], ['cpp','c++'],
  ['csharp','c# cs'], ['css'], ['xml','html'], ['sql'], ['json'], ['yaml','yml'], ['go','golang'],
  ['rust','rs'], ['kotlin','kt'], ['bash','sh shell zsh'], ['powershell','ps1 pwsh'], ['php'],
  ['diff','patch'], ['mermaid']
].map(([label,aliases=''])=>({
  label, aliases, detail:label==='mermaid' ? '图表' : aliases.replaceAll(' ',' · ') || '代码',
  apply(view, option, from, to) {
    commit(view,option,{from,to,insert:option.label},from+option.label.length)
  }
}))

function commit(view, option, changes, anchor, head=anchor) {
  view.dispatch({changes, selection:{anchor,head}, scrollIntoView:true, userEvent:'input.complete',
    annotations:[pickedCompletion.of(option), isolateHistory.of('full')]})
}

function gap(text) {
  if (text.startsWith('\n\n')) return ''
  return text.startsWith('\n') ? '\n' : '\n\n'
}

function apply(view, option, from, to) {
  const {doc, selection:{main}} = view.state
  const [start, placeholder, end] = option.template.split(/[«»]/)
  const content = main.empty ? placeholder : doc.sliceString(from,to)
  const before = option.block && from>1 && doc.sliceString(from-2,from)!=='\n\n' ? '\n' : ''
  const suffix = doc.sliceString(to,to+2)
  const after = option.block && suffix && !start.endsWith('\n\n') ? gap(suffix) : ''
  const insert = before+start+content+end+after
  const anchor = from+before.length+start.length
  commit(view,option,{from,to,insert},anchor,anchor+content.length)
  if (option.aliases==='table' && view.dom?.classList.contains('moye-live')) editTableAt(view,anchor)
}

function insertFootnote(view, option, from, to) {
  const {doc, selection:{main}} = view.state
  const taken = new Set()
  for (const line of doc.iterLines()) {
    for (const match of line.matchAll(/\[\^(\d+)\]/g)) taken.add(match[1])
  }
  let id=1
  while (taken.has(String(id))) id++
  const ref='[^'+id+']', content='脚注内容'
  if (!main.empty) from=to // append the reference after the selected words
  const changes = [{from,to,insert:ref}]
  const tail = doc.sliceString(Math.max(to,doc.length-2))
  const definition = '\n'.repeat(2-tail.match(/\n*$/)[0].length)+ref+': '
  changes.push({from:doc.length,insert:definition+content})
  const anchor=doc.length-(to-from)+ref.length+definition.length
  commit(view,option,changes,anchor,anchor+content.length)
}

function available(state, pos, fenceStart) {
  const tree = ensureSyntaxTree(state,pos,12)
  const number=state.doc.lineAt(pos).number
  if (!tree || number<=frontMatterLines(state.doc,number)) return false
  for (let n=tree.resolveInner(pos,-1); n; n=n.parent) {
    // A closing fence and a fence-like string in the body have the same
    // prefix as an opener. Only the first CodeMark may take a language.
    if (n.name==='FencedCode') return fenceStart!=null && n.firstChild?.from===fenceStart
    if (['CodeBlock','URL','LinkReference','HTMLBlock'].includes(n.name)) return false
    if (['Math','InlineCode'].includes(n.name) && pos<n.to) return false
    // An unfinished display formula isn't a Math node until its closing $$.
    if (n.name==='Paragraph') {
      const prefix=state.sliceDoc(Math.max(n.from,pos-8192),pos)
      if ((prefix.match(/^\$\$[ \t]*$/gm)?.length || 0)%2) return false
    }
  }
  return fenceStart==null
}

function canWrap(option, text, left, right) {
  if (!option.delimiter) return true
  const mark=option.delimiter[0]
  if (left===mark || right===mark || /^\s|\s$|\n/.test(text)) return false
  if (mark==='^' && left==='[') return false
  if (option.delimiter==='^' || option.delimiter==='~') {
    if (/[\s\[\]`$]/.test(text)) return false
  }
  return !text.includes(option.delimiter)
}

function result(from,to,options) {
  if (!options.length) return null
  return {from,to,options,filter:false,update:(_result,_from,_to,ctx)=>
    markdownCompletions(ctx) || {from:ctx.pos,options:[],filter:false}}
}

export function markdownCompletions({state,pos,explicit}) {
  const {doc,selection:{main,ranges}}=state
  if (state.readOnly || ranges.length!==1) return null
  const line=doc.lineAt(pos)
  // Only scan a short prefix when typing, never the entire current line.
  const prefix=pos-line.from<=72 ? doc.sliceString(line.from,pos) : ''
  const fence=/(?:`{3,}|~{3,})[ \t]*([a-z0-9+#-]*)$/i.exec(prefix)
  if (fence) {
    const query=fence[1].toLowerCase()
    if (!explicit && !query) return null
    if (!main.empty && (!explicit || main.to>line.to || !/^[a-z0-9+#-]+$/i.test(doc.sliceString(pos,main.to)))) return null
    if (!available(state,pos,line.from+fence.index)) return null
    const options=fenceLanguages.filter(o=>o.label.startsWith(query) ||
      o.aliases.split(' ').some(alias=>alias.startsWith(query)))
    options.sort((a,b)=>Number(b.label===query)-Number(a.label===query))
    return result(pos-query.length,main.to,options)
  }
  const slash=main.empty && /^\/[\p{L}\p{N}_-]*$/u.test(prefix)
  if ((!slash && !explicit) || !available(state,pos)) return null
  const from=slash ? line.from : pos, to=main.to
  const query=slash ? doc.sliceString(from+1,to).toLowerCase() : ''
  const text=main.empty ? '' : doc.sliceString(from,to)
  const left=from ? doc.sliceString(from-1,from) : '', right=doc.sliceString(to,to+1)
  const options=commands.filter(option=>{
    if (option.block && (from!==line.from || !main.empty)) return false
    if (option.firstOnly && from!==0) return false
    if (!canWrap(option,text,left,right)) return false
    return option.label.toLowerCase().includes(query) || option.aliases.split(' ').some(word=>word.startsWith(query))
  })
  return result(from,to,options)
}

export function openCompletions(view) {
  if (view.compositionStarted || view.state.readOnly) return false
  view.focus()
  return startCompletion(view)
}

function confirm(view, key) {
  if (view.compositionStarted) return false
  const item=selectedCompletion(view.state)
  const {head,empty}=view.state.selection.main
  // A complete language name needs no replacement. Let the editor start
  // the code line on the first Enter, even if suggestions are still open.
  if (key==='Enter' && empty && fenceLanguages.includes(item) &&
      view.state.sliceDoc(head-item.label.length,head).toLowerCase()===item.label) {
    closeCompletion(view)
    return false
  }
  return acceptCompletion(view)
}

export const completionExtension = [
  autocompletion({override:[markdownCompletions], defaultKeymap:false, icons:false,
    activateOnTypingDelay:35, interactionDelay:0, tooltipClass:()=> 'moye-completions'}),
  Prec.highest(keymap.of([
    {key:'Ctrl-Space',run:openCompletions},
    {key:'Escape',run:closeCompletion},
    {key:'ArrowDown',run:moveCompletionSelection(true)},
    {key:'ArrowUp',run:moveCompletionSelection(false)},
    {key:'PageDown',run:moveCompletionSelection(true,'page')},
    {key:'PageUp',run:moveCompletionSelection(false,'page')},
    ...['Tab','Enter'].map(key=>({key,run:view=>confirm(view,key)}))
  ]))
]
