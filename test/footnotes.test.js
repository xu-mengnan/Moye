import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import { installFootnotes } from '../src/footnotes.js'
import { installBlocks } from '../src/blocks.js'

function parser() {
  const md = new MarkdownIt({html:false, breaks:true, linkify:true})
  installFootnotes(md)
  return md
}

test('footnotes number references in reading order with a backlink for each occurrence', () => {
  const md = parser(), env = {}
  const tokens = md.parse('例[^乙]、例[^甲]，再见[^乙]。\n[^甲]: 一\n[^乙]: 二', env)
  const refs = tokens.find(t => t.type === 'inline').children.filter(t => t.type === 'footnote_ref')
  assert.deepEqual(refs.map(t=>t.meta), [
    {label:'乙', number:1, index:1}, {label:'甲', number:2, index:1}, {label:'乙', number:1, index:2}
  ])
  const html = md.renderer.render(tokens, md.options, env)
  assert.match(html, /id="fn-1"><p>二/)
  assert.match(html, /id="fn-2"><p>一/)
  for (const id of ['fnref-1-1','fnref-2-1','fnref-1-2']) {
    assert.ok(html.includes('id="' + id + '"'))
    assert.ok(html.includes('href="#' + id + '"'))
  }
  assert.equal((html.match(/href="#fn-1"/g) || []).length, 2)
})

test('footnote continuations retain paragraphs, inline styles and source positions', () => {
  const env = {}
  const html = parser().render([
    '[^note]: **首行**', '    续行', '', '\t第二段', '', '正文[^note]', '',
    '[^note]: 重复定义', '[^unused]: 未引用'
  ].join('\r\n'),env)
  assert.match(html, /<strong>首行<\/strong><br>\n续行<\/p>\n<p>第二段/)
  assert.equal(env.footnotes.get('note').line, 1)
  assert.equal(env.footnotes.get('note').endLine, 4)
  assert.equal(env.footnotes.get('unused').number, 0)
  assert.doesNotMatch(html, /重复定义|未引用/)
})

test('footnotes ignore escaped text, code, images, links and undefined labels', () => {
  const md = parser()
  const html = md.render([
    '\\[^a] `[^a]` [^x] [链接[^a]](https://example.org) ![图[^a]](./image.png)',
    '', '~~~', '[^a]', '[^x]: 代码', '~~~', '', '    [^a]', '', '[^a]: 未使用'
  ].join('\n'))
  assert.match(html, /\[\^a\] <code>\[\^a\]<\/code> \[\^x\]/)
  assert.match(html, /href="https:\/\/example.org">链接\[\^a\]<\/a>/)
  assert.doesNotMatch(html, /footnote-ref|footnote-backref|未使用/)
  const env = {}
  md.render('正文[^a]\n\n[^a]: 旧文档',env)
  assert.equal(md.render('新稿[^a]',env), '<p>新稿[^a]</p>\n')
})

test('footnote labels cannot create HTML or change the meaning of identifiers', () => {
  const html = parser().render([
    '脚注[^a"b="c]和[^__proto__]',
    '[^a"b="c]: <img src="x" onerror="oops">',
    '[^__proto__]: [说明](javascript:alert(1))'
  ].join('\n'))
  assert.match(html, /id="fn-2"/)
  assert.match(html, /&lt;img/)
  assert.doesNotMatch(html, /<img|a"b="c|__proto__|href="javascript:/)
})

test('cycles in footnotes terminate without duplicate note sections or dangling anchors', () => {
  const html = parser().render('参见[^a]\n\n[^a]: 甲[^b]\n[^b]: 乙[^a]')
  assert.equal((html.match(/<section class="footnotes"/g) || []).length, 1)
  assert.equal((html.match(/<li id="fn-/g) || []).length, 2)
  const ids = Array.from(html.matchAll(/ id="([^"]+)"/g), m=>m[1])
  assert.equal(ids.length, new Set(ids).size)
  for (const [,target] of html.matchAll(/ href="#([^"]+)"/g)) assert.ok(ids.includes(target))
})

test('nested footnote content does not open a second document header or table of contents', () => {
  const md = parser()
  installBlocks(md)
  const source = '# 主标题\n\n[TOC]\n\n正文[^目录][^属性]\n[^目录]: [TOC]\n[^属性]: ---\n    title: 附注\n    ---'
  const tokens = md.parse(source, {})
  assert.equal(tokens.filter(t=>t.type === 'toc').length,1)
  assert.equal(tokens.filter(t=>t.type === 'heading_open').length,1)
  assert.match(md.render(source), /title: 附注/)
})
