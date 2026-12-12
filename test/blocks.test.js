import test from 'node:test'
import assert from 'node:assert/strict'
import { Text } from '@codemirror/state'
import { frontMatterLines } from '../src/blocks.js'
import { markdownTools } from '../src/markdown.js'

const {analyze,render}=markdownTools(()=>'')

test('YAML front matter stays out of the outline, statistics and shared HTML',async()=>{
  for (const marker of ['---','...']) {
    const header=['---','title: 私人标题','tags:','  - 甲','  - 乙','# 元数据注释','summary: |','  [TOC]',marker]
    const doc=header.join('\n')+'\n# 正文\n\n内容'
    assert.equal(frontMatterLines(Text.of(doc.split('\n'))),header.length)
    assert.deepEqual(analyze(doc),{headings:[{line:10,level:1,title:'正文',id:'正文'}],count:4})
    assert.equal(await render(doc,{exporting:true}),'<h1 id="section-正文">正文</h1>\n<p>内容</p>\n')
  }
  for(const doc of ['---\n普通文本\n---','---\n未结束: 保留','前言\n\n---\ntitle: 保留\n---','---\n---']){
    assert.equal(frontMatterLines(Text.of(doc.split('\n'))),0)
    assert.match(render(doc),/<hr>/)
  }
})

test('document TOC uses actual heading ids and source lines, with no HTML injection',async()=>{
  const source='[toc]\n# ==水==\n\n## 水\n\n~~~md\n# 伪标题\n[TOC]\n~~~\n\n## <img src=x>\n'
  const info={}
  const result=analyze(source,info)
  assert.deepEqual(info.toc,[1])
  assert.deepEqual(info.headings.map(h=>h.line),[2,4,11])
  assert.deepEqual(info.headings,result.headings)
  const html=await render(source,{exporting:true})
  assert.equal(html,render(source).replace('<button type="button" class="copy-code">复制代码</button>',''))
  assert.equal(html.match(/<nav /g)?.length,1)
  assert.doesNotMatch(html,/<img /)
  assert.deepEqual([...html.matchAll(/href="#section-([^"]+)"/g)].map(m=>decodeURIComponent(m[1])),['水','水-1','img-srcx'])
  assert.equal(render('[TOC]'),'')
})

test('GitHub alerts require an unescaped marker on the first line and preserve rich content',async()=>{
  for(const kind of ['NOTE','TIP','WARNING','CAUTION','IMPORTANT']){
    const source='> [!'+kind+']\n> **重点**\n>\n> - 项目'
    const html=render(source)
    assert.ok(html.includes('class="md-alert alert-'+kind.toLowerCase()+'"'))
    assert.match(html,/<strong>重点<\/strong>/)
    assert.match(html,/<li>项目<\/li>/)
    assert.equal(await render(source,{exporting:true}),html)
    assert.equal(analyze(source).count,4)
  }
  for(const s of ['> [!OTHER]','> \\[!TIP]','> 引言\n> [!NOTE]','> [!NOTE] 普通引用','~~~\n> [!NOTE]\n~~~']){
    assert.doesNotMatch(render(s),/class="md-alert/)
  }
})

test('a literal table of contents in a code block, escaped line or inline text is inert',()=>{
  for(const line of ['    [TOC]','\\[TOC]','行文 [TOC]','> [TOC]','~~~\n[TOC]\n~~~']) {
    const html=render(line+'\n\n# 末尾')
    assert.doesNotMatch(html,/<nav /)
    assert.match(html,/\[TOC\]/)
  }
})
