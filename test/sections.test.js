import test from 'node:test'
import assert from 'node:assert/strict'
import {Text} from '@codemirror/state'
import {markdownTools} from '../src/markdown.js'
import {sectionsOf,peers,canShift,sectionChange,checkChange} from '../src/sections.js'

const {analyze}=markdownTools(()=>'')
function outline(text) {
  const doc=Text.of(text.split('\n')),preview={}
  analyze(text,preview)
  const sections=sectionsOf(doc,preview.sections)
  function apply(i,action,target) {
    const edit=sectionChange(doc,sections,sections[i],action,sections[target])
    if (!edit) return text
    checkChange(doc,edit,analyze)
    return text.slice(0,edit.from)+edit.insert+text.slice(edit.to)
  }
  return {sections,apply}
}

const intro='---\ntitle: 例子\n---\n\n[TOC]\n\n'
const a='# 甲\n\n### 重复\n\n~~~go\n# 留在代码里\n~~~\n\n> ## 引用\n\n正文'
const b='# 乙\n\n## 重复\n\n第二节 🌲'
const c='# 丙\n\n最后一节'
const fixture=intro+[a,b,c].join('\n\n')

test('only root headings are movable, with all descendants and their literal syntax',()=>{
  const {sections,apply}=outline(fixture)
  assert.deepEqual(sections.map(s=>s.title),['甲','重复','乙','重复','丙'])
  assert.equal(peers(sections,sections[2]).up.index,0)
  assert.equal(peers(sections,sections[2]).down.index,4)
  assert.equal(apply(0,'before',1),fixture)
  assert.equal(apply(0,'after',1),fixture)
  assert.equal(apply(1,'down'),fixture)
  assert.equal(apply(0,'down'),intro+[b,a,c].join('\n\n'))
  assert.equal(apply(0,'after',4),intro+[b,c,a].join('\n\n'))
  assert.equal(apply(4,'before',0),intro+[c,a,b].join('\n\n'))
  assert.equal(apply(0,'delete'),intro+[b,c].join('\n\n'))
  assert.equal(apply(2,'duplicate'),intro+[a,b,b,c].join('\n\n'))
  assert.equal(apply(4,'duplicate'),fixture+'\n\n'+c)
  assert.equal(apply(0,'demote'),fixture.replace('# 甲','## 甲').replace('### 重复','#### 重复'))
})

test('a whole-tree depth limit or an unclosed fence never produces a partial edit',()=>{
  const {sections,apply}=outline('# 标题\n\n###### 末级\n\n# 结尾\n\n~~~go\nx')
  assert.ok(!canShift(sections,sections[0],1))
  assert.throws(()=>apply(0,'demote'),/一级到六级/)
  assert.throws(()=>apply(0,'promote'),/一级到六级/)
  assert.throws(()=>apply(2,'up'),/改变其他标题/)
})

test('Setext headings, emoji, title markup and final line separators are preserved',()=>{
  const text='一 **二**\n=====\n\n🌳\n---\n\n正文\n\n# 尾声\n'
  const {apply}=outline(text)
  assert.equal(apply(0,'demote'),'一 **二**\n-----\n\n### 🌳\n\n正文\n\n# 尾声\n')
  assert.equal(apply(1,'promote'),text.replace('---','==='))
  assert.equal(apply(2,'up'),'# 尾声\n\n一 **二**\n=====\n\n🌳\n---\n\n正文\n')
  assert.equal(outline('# 甲\n# 乙').apply(0,'down'),'# 乙\n# 甲')
  assert.equal(outline('# 甲\n# 乙\n').apply(1,'up'),'# 乙\n# 甲\n')
})
