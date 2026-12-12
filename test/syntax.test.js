import test from 'node:test'
import assert from 'node:assert/strict'
import { markdownTools } from '../src/markdown.js'
import { parser } from '@lezer/markdown'
import { mathLanguage } from '../src/live.js'
import { highlightRanges } from '../src/syntax.js'
import { diagram } from '../src/diagrams.js'

const {render, analyze} = markdownTools(() => '')
const fence = (language, body) => ['~~~' + language, body, '~~~'].join('\n')

test('code colors preserve text, unknown languages degrade to escaped Markdown, exports omit controls', async () => {
  const code = 'const city = "杭州"; // 注释'
  const source = fence('js', code)
  const html = render(source)
  assert.match(html, /class="copy-code"/)
  assert.match(html, /class="hljs-keyword">const/)
  const marks = {}
  highlightRanges(code, 'js', (a,b,cls) => {marks[cls] = code.slice(a,b)})
  assert.equal(marks['hljs-string'], '"杭州"')
  assert.equal(marks['hljs-comment'], '// 注释')
  const unknown = render(fence('no-language', '<a>中文</a>'))
  assert.match(unknown, /&lt;a&gt;中文&lt;\/a&gt;/)
  assert.doesNotMatch(unknown, /hljs-|<a>/)
  const exported = await render(source, {exporting:true})
  assert.doesNotMatch(exported, /<button|<script/)
  assert.match(exported, /hljs-keyword/)
})

test('math respects escapes, code, prices, line numbers and multiline display mode', () => {
  const source = [
    '写作 $a^2+b^2=c^2$，价格 $5 到 $10', '', '\\$100，金额 \\$200', '',
    '$$', '\\frac{1}{2}', '$$', '', '## 下一章', '', fence('js', '$price$')
  ].join('\n')
  const html = render(source)
  assert.equal(html.match(/class="katex"/g)?.length, 2)
  assert.match(html, /class="katex-display"/)
  assert.match(html, /\$5 到 \$10/)
  assert.equal(analyze(source).headings[0].line, 9)
  const tree = parser.configure(mathLanguage).parse(source)
  const matches = []
  tree.iterate({enter(t) { if (t.name === 'Math') matches.push(source.slice(t.from, t.to)) }})
  assert.deepEqual(matches, ['$a^2+b^2=c^2$', '$$\n\\frac{1}{2}\n$$'])
  assert.doesNotMatch(render('$\\href{https://example.org}{网站}$'), /<a\b|href="/)
  assert.match(render('$\\notvalid{a}$'), /class="math-invalid"/)
})

test('Mermaid flowcharts keep both labeled branches and contain only a portable SVG image', async () => {
  const source = 'graph LR;A[启动]-->B{完成？};B -->|是| C[退出];B -- 否 --> D[等待]'
  const html = await render(fence('mermaid',source), {exporting:true})
  assert.match(html, /<img alt="Mermaid 图表" src="data:image\/svg\+xml;/)
  assert.doesNotMatch(html, /<svg|<script|<button/)
  const svg = decodeURIComponent(html)
  assert.match(svg, />等待<\/text>/)
  assert.match(svg, />退出<\/text>/)
  assert.doesNotMatch(svg, /@import|fonts\.googleapis\.com/)
  assert.equal(await diagram('flowchart LR\n' + 'A --> B\n'.repeat(250)), '')
  const fallback = await render(fence('mermaid','unsupported <abc>'), {exporting:true})
  assert.match(fallback, /<code class="language-mermaid">unsupported &lt;abc&gt;/)
})
