import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { markdown } from '@codemirror/lang-markdown'
import { GFM } from '@lezer/markdown'
import { livePreview } from '../src/live.js'

function editor(doc) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ extensions: [GFM] }), livePreview(() => '', () => '')]
  })
  // EditorView normally continues parsing in idle time. In this DOM-free
  // fixture, finish the initial decoration window before asserting its ranges.
  const end = state.doc.line(Math.min(state.doc.lines, 500)).to
  const tree = ensureSyntaxTree(state, end, 2000)
  assert.ok(tree, 'Markdown parse did not finish the first viewport')
  return tree === syntaxTree(state) ? state : state.update({}).state
}

// Exercise the same state transitions as an EditorView, without mounting a DOM.
function focus(state, anchor, head = anchor, active = true) {
  const effects = state.facet(EditorView.focusChangeEffect).map(fn => fn(state, active))
  return state.update({ selection: { anchor, head }, effects }).state
}

function decorations(state, facet = EditorView.decorations) {
  const result = []
  for (const provider of state.facet(facet)) {
    const set = typeof provider === 'function' ? provider({ state }) : provider
    set.between(0, state.doc.length, (from, to, value) => {
      result.push({ from, to, ...value.spec })
    })
  }
  return result.sort((a, b) => a.from - b.from)
}

const withClass = (state, name) => decorations(state).filter(d => d.class?.split(' ').includes(name))
const blocks = state => decorations(state).filter(d => d.block).map(d => state.sliceDoc(d.from, d.to))

test('live styles respect heading levels, inline marks and fenced code boundaries', () => {
  const state = editor([
    '# 标题', '## 二', '### 三', '#### 四', '##### 五', '###### 六', '',
    '> **重点** *斜体* ~~删除~~ `代码`', '', '```md', '# 这不是标题', '**不是加粗**', '```'
  ].join('\n'))
  for (let i = 1; i <= 6; i++) assert.equal(withClass(state, 'live-h' + i).length, 1)
  assert.equal(withClass(state, 'live-quote').length, 1)
  assert.equal(withClass(state, 'live-fenced').length, 4)
  for (const [cls, label] of Object.entries({ strong: '重点', em: '斜体', strike: '删除', code: '代码' })) {
    assert.deepEqual(withClass(state, 'live-' + cls).map(d => state.sliceDoc(d.from, d.to)), [label])
  }
})

test('focus reveals only the selected lines and blur restores picture and table previews', () => {
  const image = '![湖](moye://mountains)', table = '| 甲 | 乙 |\n| --- | --- |\n| A | B |'
  const doc = '# 标题\n\n' + image + '\n\n' + table
  const initial = editor(doc)
  assert.deepEqual(blocks(initial), [image, table])
  const picture = focus(initial, doc.indexOf('湖'))
  assert.deepEqual(blocks(picture), [table])
  const row = focus(picture, doc.indexOf('B'))
  assert.deepEqual(blocks(row), [image])
  const selected = focus(row, 0, doc.length)
  assert.equal(decorations(selected).some(d => d.preview), false)
  const blurred = focus(selected, 0, 0, false)
  assert.deepEqual(blocks(blurred), [image, table])
  assert.equal(blurred.sliceDoc(), doc)
})

test('checkbox previews follow Markdown edits and never replace the selected task', () => {
  const doc = '- [ ] 写稿\n- [X] 校对'
  const checks = state => decorations(state).filter(d => d.widget?.checked != null).map(d => d.widget.checked)
  let state = editor(doc)
  assert.deepEqual(checks(state), [false, true])
  state = state.update({ changes: { from: 3, to: 4, insert: 'x' } }).state
  assert.deepEqual(checks(state), [true, true])
  assert.equal(withClass(state, 'live-done').length, 2)
  assert.deepEqual(checks(focus(state, 4)), [true])
})

test('large embedded image URLs stay folded as one atomic range while the alt text is edited', () => {
  const url = 'data:image/png;base64,' + 'YWJj'.repeat(16384)
  const doc = '![湖](' + url + ')'
  let state = focus(editor(doc), 2)
  state = state.update({ changes: { from: 2, to: 3, insert: '山湖' } }).state
  assert.deepEqual(blocks(state), [])
  const atoms = decorations(state, EditorView.atomicRanges)
  assert.equal(atoms.length, 1)
  assert.equal(state.sliceDoc(atoms[0].from, atoms[0].to), url)
  assert.ok(decorations(state).some(d => d.widget && d.from === atoms[0].from && d.to === atoms[0].to))
  assert.equal(state.sliceDoc(), doc.replace('湖', '山湖'))
})

test('live links expose only external web and email destinations to the click handler', () => {
  const state = editor('[网页](https://example.org) [邮件](mailto:m@example.org) [本地](file:///a) [脚本](javascript:noop)')
  assert.deepEqual(withClass(state, 'live-link').map(d => d.attributes['data-live-link']).filter(Boolean),
    ['https://example.org/', 'mailto:m@example.org'])
})

test('a long note limits initial decorations and can be replaced with a short one', () => {
  const doc = '# 山\n'.repeat(20000)
  let state = editor(doc)
  assert.equal(state.doc.lines, 20001)
  const initial = withClass(state, 'live-h1')
  assert.ok(initial.length > 0 && initial.length <= 500)
  assert.ok(initial.every(d => d.from < state.doc.line(501).from))
  state = state.update({ changes: { from: doc.length, insert: '末尾' } }).state
  assert.equal(state.doc.line(20001).text, '末尾')
  state = state.update({ changes: { from: 0, to: state.doc.length, insert: '## 新文档' } }).state
  assert.equal(withClass(state, 'live-h1').length, 0)
  assert.equal(withClass(state, 'live-h2').length, 1)
})
