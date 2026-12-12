import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import { GFM, parser } from '@lezer/markdown'
import { inlineLanguage, installInlineMarks } from '../src/inline-marks.js'
import { installMath, mathLanguage } from '../src/math.js'

const md = new MarkdownIt({html:false, linkify:true})
installMath(md)
installInlineMarks(md)
const editor = parser.configure([GFM, mathLanguage, inlineLanguage])

function marks(text) {
  const ranges = []
  editor.parse(text).iterate({enter({name, from, to, node}) {
    if (!['Highlight','Superscript','Subscript'].includes(name)) return
    assert.equal(node.firstChild.name, 'InlineMark')
    assert.equal(node.lastChild.name, 'InlineMark')
    ranges.push([name, text.slice(from, to)])
  }})
  return ranges
}

test('editor and reader preserve Chinese text and nested emphasis in highlighted headings', () => {
  const text = '# 水是==**H~2~O**==，面积是 x^2^。'
  assert.equal(md.render(text), '<h1>水是<mark><strong>H<sub>2</sub>O</strong></mark>，面积是 x<sup>2</sup>。</h1>\n')
  assert.deepEqual(marks(text), [
    ['Highlight','==**H~2~O**=='], ['Subscript','~2~'], ['Superscript','^2^']
  ])
  const link = '[==文字==](https://example.org/?a==b)'
  assert.equal(md.renderInline(link), '<a href="https://example.org/?a==b"><mark>文字</mark></a>')
  assert.deepEqual(marks(link), [['Highlight','==文字==']])
})

test('single tilde and caret do not consume strike, footnote markers, math or code', () => {
  const text = ['~~已删除~~ [^a][^b] `x^2^ H~2~O ==原样==` $a^2+b^2$',
    '', '~~~md', 'H~2~O  x^2^ ==高亮==', '~~~'].join('\n')
  assert.deepEqual(marks(text), [])
  const html = md.render(text)
  assert.match(html, /<s>已删除<\/s>/)
  assert.match(html, /class="katex"/)
  assert.doesNotMatch(html, /<(mark|sub|sup)>/)
  assert.equal(md.renderInline('~~旧~~ 新~下~^上^'), '<s>旧</s> 新<sub>下</sub><sup>上</sup>')
})

test('escaped markers, malformed delimiters and unescaped spaces remain literal', () => {
  for (const text of ['==', '===x===', '== 开头==', '==结尾 ==', 'a == b == c', 'a^2', 'H~2',
    'x^a b^', 'x~a b~', 'x^a\nb^', 'x^^2^^', '\\==文字==', 'x\\^2^', 'H\\~2~O']) {
    assert.deepEqual(marks(text), [], text)
    assert.equal(md.renderInline(text), text.replace('\\',''), text)
  }
  const escaped = 'x^a\\ b^~2\\~3~'
  assert.equal(md.renderInline(escaped), 'x<sup>a b</sup><sub>2~3</sub>')
  assert.deepEqual(marks(escaped), [['Superscript','^a\\ b^'], ['Subscript','~2\\~3~']])
})

test('highlight delimiters stay outside a bare URL in both views', () => {
  const url = 'https://example.org/api?q=2'
  const text = '链接==' + url + '==。'
  assert.equal(md.renderInline(text), '链接<mark><a href="' + url + '">' + url + '</a></mark>。')
  assert.deepEqual(marks(text), [['Highlight','==' + url + '==']])
  const link = editor.parse(text).topNode.firstChild.getChild('Highlight').getChild('URL')
  assert.equal(text.slice(link.from,link.to), url)
})

test('markers encode untrusted text and work inside tables', () => {
  assert.equal(md.renderInline('==<script>== x^<i>^ y~<b>~'),
    '<mark>&lt;script&gt;</mark> x<sup>&lt;i&gt;</sup> y<sub>&lt;b&gt;</sub>')
  const text = '| 化学式 | 面积 |\n| --- | --- |\n| ==H~2~O== | a^2^ |'
  assert.match(md.render(text), /<td><mark>H<sub>2<\/sub>O<\/mark><\/td>/)
  assert.equal(marks(text).length, 3)
})
