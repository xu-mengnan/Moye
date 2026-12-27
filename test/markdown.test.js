import test from 'node:test'
import assert from 'node:assert/strict'
import {
  coverURI, decodeDocument, encodeDocument, fileName, imageData, markdownTools, webImage
} from '../src/markdown.js'

const thumbnail = 'data:image/png;base64,YWJj'
const { analyze, render } = markdownTools(url => url === coverURI ? thumbnail : webImage(url))

test('outline and HTML agree on source lines, duplicate sections and Chinese links', () => {
  const doc = '# **山湖** 与 `川`\n\n## 山湖\n\n## 山湖\n\n[跳转](#山湖-1)'
  assert.deepEqual(analyze(doc), {
    headings: [
      { level: 1, title: '山湖 与 川', line: 1, id: '山湖-与-川' },
      { level: 2, title: '山湖', line: 3, id: '山湖' },
      { level: 2, title: '山湖', line: 5, id: '山湖-1' }
    ],
    count: 10
  })
  const html = render(doc)
  assert.match(html, /<h2 id="section-山湖-1">山湖<\/h2>/)
  assert.ok(html.includes('href="#section-' + encodeURIComponent('山湖-1') + '"'))
})

test('reading mode preserves tasks, tables, code and setext headings', () => {
  const doc = [
    '山', '===', '', '- [ ] 写稿', '- [x] 校对', '', '```md', '# 伪标题', '```', '',
    '| 甲 | 乙 |', '| --- | --- |', '| A | B |'
  ].join('\n')
  assert.deepEqual(analyze(doc).headings, [{ level: 1, title: '山', line: 1, id: '山' }])
  const html = render(doc)
  assert.match(html, /<input type="checkbox" disabled>写稿/)
  assert.match(html, /<input type="checkbox" disabled checked>校对/)
  assert.match(html, /<code class="language-md"># 伪标题/)
  assert.match(html, /<table>[\s\S]*<td>B<\/td>/)
})

test('raw HTML stays text and only web, mail and in-document links are active', () => {
  const html = render([
    '<script>alert(1)</script>', '', '<img src=x onerror=alert(1)>', '',
    '[JS](javascript:alert(1)) [磁盘](file:///tmp/demo.md) [相对](./demo.md) [其他](ftp://example.org)',
    '[网页](https://example.org) [邮箱](mailto:n@example.org) [锚点](#foo)'
  ].join('\n'))
  assert.doesNotMatch(html, /<(?:script|img)\b/i)
  assert.match(html, /&lt;script&gt;/)
  assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map(m => m[1]),
    ['https://example.org', 'mailto:n@example.org', '#foo'])
  assert.equal(html.match(/rel="noopener noreferrer"/g)?.length, 2)
})

test('images use the resolver, escape missing alt text and suppress referrers', () => {
  const html = render('![山](moye://mountains)\n\n![图<ab>](file.png)\n\n![云](https://example.org/x.png)')
  assert.ok(html.includes('src="' + thumbnail + '"'))
  assert.match(html, /class="cover"/)
  assert.match(html, /图&lt;ab&gt;/)
  assert.doesNotMatch(html, /file\.png/)
  assert.equal(html.match(/referrerpolicy="no-referrer"/g)?.length, 2)
  assert.equal(webImage('https://EXAMPLE.org/湖'), 'https://example.org/' + encodeURIComponent('湖'))
  for (const url of ['javascript:noop', 'file:///tmp/a', '//example.org', 'https://', thumbnail]) {
    assert.equal(webImage(url), '')
  }
  assert.ok(imageData.test(thumbnail))
  for (const url of ['data:text/html;base64,YWJj', 'data:image/svg+xml;base64,YWJj', thumbnail + '"']) {
    assert.equal(imageData.test(url), false)
  }
})

test('UTF-8 with or without a BOM preserves LF, CRLF and CR on save', () => {
  const encoder = new TextEncoder()
  for (const bom of [true, false]) {
    for (const eol of ['\n', '\r\n', '\r']) {
      const text = '# 散步 🌲\n\n路上\n'
      const bytes = encoder.encode((bom ? '\ufeff' : '') + text.replaceAll('\n', eol))
      const doc = decodeDocument(bytes.buffer)
      assert.deepEqual(doc, { text, bom, eol })
      assert.deepEqual(encoder.encode(encodeDocument(doc)), bytes)
    }
  }
  assert.deepEqual(decodeDocument(new ArrayBuffer(0)), { text: '', bom: false, eol: '\n' })
})

test('export resolves title aliases like the reader and keeps unrecognized fragments intact', async()=>{
  const doc='## API\n## Go 并发\n## API\n\n[一](#API) [二](#Go%20并发) [三](#api-1) [四](#缺失) [五](#section-api) [六](#) [七](./x.md#API)'
  const html=await render(doc,{exporting:true})
  assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map(m=>decodeURIComponent(m[1])),
    ['#section-api','#section-go-并发','#section-api-1','#缺失','#section-api','#','./x.md#API'])
  assert.deepEqual(analyze('# API\n# API-1\n# API\n# API').headings.map(h=>h.id),['api','api-1','api-2','api-3'])
})

test('binary and malformed UTF-8 files fail before editing', () => {
  assert.throws(() => decodeDocument(Uint8Array.of(0x61, 0, 0x62).buffer))
  assert.throws(() => decodeDocument(Uint8Array.of(0xc3, 0x28).buffer))
})

test('file names keep known extensions and replace path separators', () => {
  assert.equal(fileName('  '), '未命名.md')
  assert.equal(fileName('章/节:序言'), '章-节-序言.md')
  assert.equal(fileName('笔记.MARKDOWN  '), '笔记.MARKDOWN')
  assert.equal(fileName('NUL.txt'), '_NUL.txt')
})
