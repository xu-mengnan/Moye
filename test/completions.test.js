import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { CompletionContext } from '@codemirror/autocomplete'
import { markdown } from '@codemirror/lang-markdown'
import { history, undo } from '@codemirror/commands'
import { GFM } from '@lezer/markdown'
import { mathLanguage } from '../src/math.js'
import { markdownCompletions, completionExtension } from '../src/completions.js'
import '../src/syntax.js' // Register the same highlighters as the editor.
import hljs from 'highlight.js/lib/core'

function fixture(doc, anchor=doc.length, head=anchor) {
  const state=EditorState.create({doc,selection:{anchor,head},extensions:[
    history(),markdown({extensions:[GFM,mathLanguage]}),completionExtension
  ]})
  return {state,dispatch(tr) { this.state=tr.state || this.state.update(tr).state }}
}
function complete(view, explicit=false) {
  return markdownCompletions(new CompletionContext(view.state,view.state.selection.main.from,explicit))
}
function insert(view, label, explicit=false) {
  const result=complete(view,explicit)
  const item=result?.options.find(option=>option.label===label)
  assert.ok(item,label)
  item.apply(view,item,result.from,result.to)
  const range=view.state.selection.main
  return view.state.sliceDoc(range.from,range.to)
}

test('slash commands support English and Chinese, metadata only at the document start',()=>{
  for (const [word,label] of Object.entries({
    toc:'文内目录',表格:'表格',CODE:'代码块',todo:'任务列表',脚注:'脚注',高亮:'文本高亮',
    sup:'上标',sub:'下标',math:'数学公式',mermaid:'Mermaid 流程图',yaml:'YAML 头信息',
    note:'说明块',tip:'提示块',important:'重要块',warning:'警告块',caution:'注意块',h6:'六级标题'
  })) {
    const view=fixture('/'+word)
    assert.equal(complete(view).options[0].label,label)
    insert(view,label)
    assert.doesNotMatch(view.state.sliceDoc(),/[«»]/)
  }
  assert.equal(complete(fixture('内容\n/yaml')),null)
  assert.equal(complete(fixture('/xyz')),null)
})

test('do not open the palette for ordinary typing, paths, code, math or YAML metadata',()=>{
  for(const doc of ['普通文本','https://host/toc','./file','a/b','/toc ','//','    /toc','~~~js\n/toc','$$\n/toc'])
    assert.equal(complete(fixture(doc)),null,doc)
  for(const doc of ['`/toc`','~~~js\n/toc\n~~~','$/toc$','$$\n/toc\n$$','---\ntitle: A\n/toc\n---']) {
    const view=fixture(doc,doc.indexOf('toc')+3)
    assert.equal(complete(view,true),null,doc)
  }
})

test('a running menu refilters immediately and closes on unknown suffixes or whitespace',()=>{
  for (const [prefix,label] of [['/toc','文内目录'],['/h1','一级标题'],['/提示','提示块']]) {
    for (const extra of [' ', 'x']) {
      const view=fixture('/')
      let result=complete(view)
      for (const ch of prefix.slice(1)+extra) {
        const state=view.state
        view.dispatch(state.update({...state.replaceSelection(ch),userEvent:'input.type'}))
        const next=new CompletionContext(view.state,view.state.selection.main.head,false)
        result=result.update(result,0,next.pos,next)
        if (view.state.sliceDoc()===prefix) assert.equal(result.options[0].label,label)
      }
      assert.equal(result.options.length,0)
      assert.equal(view.state.sliceDoc(),prefix+extra)
    }
  }
})

test('block completions preserve trailing text, select the editable field and undo together',()=>{
  const original='前文\n/tip后文'
  const view=fixture(original,original.indexOf('后文'))
  assert.equal(insert(view,'提示块'),'内容')
  assert.equal(view.state.sliceDoc(),'前文\n\n> [!TIP]\n> 内容\n\n后文')
  const dispatch=tr=>{view.state=tr.state}
  assert.ok(undo({state:view.state,dispatch}))
  assert.equal(view.state.sliceDoc(),original)
})

test('explicit inline suggestions wrap a selection without deleting text',()=>{
  const view=fixture('在这里写作',1,3)
  assert.ok(!complete(view,true).options.some(o=>o.label==='表格'))
  assert.equal(insert(view,'文本高亮',true),'这里')
  assert.equal(view.state.sliceDoc(),'在==这里==写作')
  const sub=fixture('H2O',2,1)
  assert.equal(insert(sub,'下标',true),'2')
  assert.equal(sub.state.sliceDoc(),'H~2~O')
})

test('footnote completion preserves the selected words and chooses a free ID',()=>{
  const view=fixture('说明文字。\n\n[^1]: 已有',0,4)
  assert.equal(insert(view,'脚注',true),'脚注内容')
  assert.equal(view.state.sliceDoc(),'说明文字[^2]。\n\n[^1]: 已有\n\n[^2]: 脚注内容')
  const empty=fixture('/fn')
  assert.equal(insert(empty,'脚注'),'脚注内容')
  assert.equal(empty.state.sliceDoc(),'[^1]\n\n[^1]: 脚注内容')
})

test('a bare opening fence requires explicit completion and lists all code languages plus Mermaid',()=>{
  for (const marker of ['```','~~~','  ```` ']) {
    const view=fixture(marker)
    assert.equal(complete(view),null)
    const labels=complete(view,true).options.map(o=>o.label)
    assert.equal(labels.length,20)
    assert.deepEqual(new Set(labels),new Set([...hljs.listLanguages(),'mermaid']))
  }
})

test('fence suggestions replace only the language prefix, leaving flags, body and closer untouched',()=>{
  for (const [marker,query,expected] of [
    ['```','py','python'],['~~~','mer','mermaid'],['> ```` ','PY','python'],
    ['~~~','java','java'],['```','c++','cpp'],['~~~','js','javascript']
  ]) {
    const start='前文\n\n'+marker, suffix=' title="示例"\nprint(1)\n```\n后文'
    const view=fixture(start+query+suffix,start.length+query.length)
    assert.equal(complete(view).options[0].label,expected)
    assert.equal(insert(view,expected),'')
    assert.equal(view.state.sliceDoc(),start+expected+suffix)
    assert.equal(view.state.selection.main.head,start.length+expected.length)
  }
  const placeholder=fixture('```js\n\n```',3,5)
  insert(placeholder,'python',true)
  assert.equal(placeholder.state.sliceDoc(),'```python\n\n```')
})

test('closing fences, code contents, flags and unknown languages never take over the keyboard',()=>{
  for (const doc of ['~~~\n~~~','```python\n```','~~~\n```py','```\n```py','    ~~~py',
    '```unknown','```js py','```js\n/py','~~~\n~~~mer']) {
    assert.equal(complete(fixture(doc)),null,doc)
    assert.equal(complete(fixture(doc),true),null,doc)
  }
  const view=fixture('```py'), previous=complete(view)
  const {state}=view
  view.dispatch(state.update({...state.replaceSelection('x'),userEvent:'input.type'}))
  const next=new CompletionContext(view.state,view.state.selection.main.head,false)
  assert.equal(previous.update(previous,3,next.pos,next).options.length,0)
  assert.equal(view.state.sliceDoc(),'```pyx')
})
