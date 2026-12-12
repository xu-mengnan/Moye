import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { foldEffect, foldedRanges, unfoldEffect } from '@codemirror/language'
import { headingEffects, headingFolding, headingRanges, foldEditor } from '../src/folding.js'
import { markdownTools } from '../src/markdown.js'

const {analyze}=markdownTools(()=>'')
function fixture(doc) {
  const view={
    state:EditorState.create({doc,extensions:[headingFolding()]}),
    dispatch(spec) { this.state=this.state.update(spec).state },
    refresh() {
      const preview={}
      analyze(this.state.sliceDoc(),preview)
      this.dispatch({effects:headingEffects(this.state,preview.sections)})
      this.ranges=headingRanges(this.state.doc,preview.sections)
    },
    folded() {
      const result=[]
      foldedRanges(this.state).between(0,this.state.doc.length,(from,to)=>{
        result.push(this.state.sliceDoc(from,to))
      })
      return result
    }
  }
  view.refresh()
  return view
}

test('section ranges end at peers or ancestors and skip whitespace-only sections',()=>{
  const view=fixture('# 同名\n正文\n### 小节\nA\n## 二级\nB\n# 同名\n\n# 末尾')
  assert.deepEqual(view.ranges.map(r=>[r.title,view.state.sliceDoc(r.from,r.to)]),[
    ['同名','\n正文\n### 小节\nA\n## 二级\nB'],['小节','\nA'],['二级','\nB']
  ])
})

test('Setext keeps its entire heading, ignoring YAML, fenced code and quoted headings',()=>{
  const text=['---','title: 墨页','---','标题','上下两行','===','','~~~md','# 示例','~~~','','> # 摘录','','末尾'].join('\n')
  const view=fixture(text)
  assert.equal(view.ranges.length,1)
  assert.equal(text.slice(0,view.ranges[0].from),text.slice(0,text.indexOf('===')+3))
  assert.equal(view.ranges[0].to,text.length)
})

test('nested folding never mutates text, preserves child folds and reveals navigation targets',()=>{
  const text='# 甲\n\n内容\n\n## 乙\n\n正文\n\n# 丙\n\n最后一个字'
  const view=fixture(text)
  const [a,b]=view.ranges
  view.dispatch({selection:{anchor:text.indexOf('正文')}})
  foldEditor(view,true)
  assert.equal(view.folded().length,3)
  assert.equal(view.state.selection.main.head,a.from)
  view.dispatch({effects:unfoldEffect.of(a)})
  assert.equal(view.folded().length,2)
  view.dispatch({effects:foldEffect.of(a)})
  view.dispatch({selection:{anchor:b.start},effects:EditorView.scrollIntoView(b.start)})
  assert.deepEqual(view.folded(),['\n\n最后一个字'])
  view.dispatch({selection:{anchor:text.indexOf('最后一个字'),head:text.length}})
  assert.deepEqual(view.folded(),[])
  foldEditor(view,true)
  foldEditor(view,false)
  assert.deepEqual(view.folded(),[])
  assert.equal(view.state.sliceDoc(),text)
})

test('edits map surviving folds and invalidate a removed header',()=>{
  const view=fixture('# 标题\n正文\n# 另一个标题\n内容')
  foldEditor(view,true)
  view.dispatch({changes:{from:0,insert:'序言\n\n'}})
  view.refresh()
  assert.deepEqual(view.folded(),['\n正文','\n内容'])
  view.dispatch({changes:{from:4,to:6,insert:''}})
  view.refresh()
  assert.deepEqual(view.folded(),['\n内容'])
})
