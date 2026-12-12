import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {markdown} from '@codemirror/lang-markdown'
import {foldedRanges, unfoldAll} from '@codemirror/language'
import {history, undo, redo, undoDepth} from '@codemirror/commands'
import {codeNewline, setCodeLanguage, codeFolds, restoreCodeFolds} from '../src/code-blocks.js'
import {headingEffects, headingFolding, foldEditor, headingSnapshot} from '../src/folding.js'
import {markdownTools} from '../src/markdown.js'

const {analyze,render}=markdownTools(()=>'')
function editor(doc,anchor=0) {
  const view={
    state:EditorState.create({doc,selection:{anchor},extensions:[history(),markdown(),headingFolding()]}),
    dispatch(spec) {view.state=view.state.update(spec).state},
    refresh() {
      const preview={}
      analyze(view.state.sliceDoc(),preview)
      view.dispatch({effects:headingEffects(view.state,preview.sections)})
    }
  }
  view.refresh()
  return view
}

test('language changes only the first info token, including nested and empty fences, with a single undo step',()=>{
  for (const [head,next] of [['~~~js file=a.js','~~~python file=a.js'],['~~~','~~~python'],
    ['> ~~~   OTHER    more  ','> ~~~   python    more  ']]) {
    const body=head.startsWith('>') ? '\n> 中文\n> ~~~' : '\n内容\n~~~'
    const view=editor(head+body)
    assert.equal(setCodeLanguage(view,head.length,'bad\nlanguage'),false)
    assert.ok(setCodeLanguage(view,head.length,'python'))
    assert.equal(view.state.sliceDoc(),next+body)
    assert.equal(undoDepth(view.state),1)
    assert.ok(undo(view))
    assert.equal(view.state.sliceDoc(),head+body)
    assert.ok(redo(view))
    assert.equal(view.state.sliceDoc(),next+body)
  }
})

test('Enter preserves whitespace, indents brackets and Python suites, and handles paired delimiters atomically',()=>{
  for (const [before,after] of [
    ['~~~js\n    first|','~~~js\n    first\n    |'],
    ['~~~js\n\tif (ok) {|','~~~js\n\tif (ok) {\n\t\t|'],
    ['~~~json\n  [|]','~~~json\n  [\n    |\n  ]'],
    ['~~~py\nif 好: # 注释|','~~~py\nif 好: # 注释\n    |'],
    ['> ~~~python|','> ~~~python\n> |'],
    ['- ~~~js|','- ~~~js\n  |'],
    ['> ~~~python\n>   ok:|','> ~~~python\n>   ok:\n>       |'],
    ['~~~js\n|','~~~js\n\n|']
  ]) {
    const end=before.startsWith('>') ? '\n> ~~~' : '\n~~~'
    const doc=before.replace('|','')+end
    const view=editor(doc,before.indexOf('|'))
    assert.ok(codeNewline(view))
    assert.equal(view.state.sliceDoc(),after.replace('|','')+end)
    assert.equal(view.state.selection.main.head,after.indexOf('|'))
    assert.ok(undo(view))
    assert.equal(view.state.sliceDoc(),doc)
  }
})

test('normal Markdown, fence boundaries, IME and selections retain the standard Enter action',()=>{
  for (const doc of ['# 标题','- 任务','~~~python','~~~js\nok\n~~~']) {
    assert.equal(codeNewline(editor(doc,doc.length)),false)
  }
  const view=editor('~~~python\nif x:',15)
  view.compositionStarted=true
  assert.equal(codeNewline(view),false)
  view.compositionStarted=false
  view.dispatch({selection:{anchor:10,head:15}})
  assert.equal(codeNewline(view),false)
})

test('code and heading folds coexist, map through edits and reopen on navigation without changing saved Markdown',async()=>{
  const doc='# 小节\n\n~~~js\nconst x = 1\n\n// 第二行\n~~~\n\n结尾'
  const view=editor(doc)
  const range={from:view.state.doc.line(3).to,to:view.state.doc.line(7).to}
  restoreCodeFolds(view,[null,{from:0,to:Infinity},{from:1,to:2},range])
  assert.deepEqual(codeFolds(view.state),[range])
  foldEditor(view,true)
  view.refresh()
  assert.equal(foldedRanges(view.state).size,2)
  assert.equal(headingSnapshot(view.state).length,1)
  foldEditor(view,false)
  assert.deepEqual(codeFolds(view.state),[range])
  assert.equal(foldedRanges(view.state).size,1)
  assert.equal(undoDepth(view.state),0)
  assert.equal(view.state.sliceDoc(),doc)
  const html=await render(view.state.sliceDoc(),{exporting:true})
  assert.match(html,/第二行/)
  assert.doesNotMatch(html,/code-tools|code-fold|data-code-line|copy-code|<button/)
  unfoldAll(view)
  restoreCodeFolds(view,[range])
  view.dispatch({changes:{from:0,insert:'前言\n'}})
  view.refresh()
  assert.deepEqual(codeFolds(view.state),[{from:range.from+3,to:range.to+3}])
  view.dispatch({selection:{anchor:view.state.doc.line(5).from}})
  assert.deepEqual(codeFolds(view.state),[])
  const invalid=editor('~~~js\n正文\n没有结束符')
  restoreCodeFolds(invalid,[{from:5,to:invalid.state.doc.length}])
  assert.equal(foldedRanges(invalid.state).size,0)
})
