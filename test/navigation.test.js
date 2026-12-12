import test from 'node:test'
import assert from 'node:assert/strict'
import {parseLocalLink,siblingPath,findHeading} from '../src/links.js'
import {markdownTools} from '../src/markdown.js'
import {compareLines} from '../src/comparison.js'
import {diskUpdate} from '../src/external.js'

test('relative document links preserve Chinese fragments, spaces and literal escapes',async()=>{
  const {render,analyze}=markdownTools(()=>false)
  const note='[笔记](../图%20文/索引%23%2520.md#第二节)'
  const parsed=render(note).match(/data-document="([^"]+)"/)
  assert.deepEqual(parseLocalLink(parsed[1]),{path:'../图 文/索引#%20.md',anchor:'第二节'})
  assert.equal(siblingPath('C:\\库\\笔记\\文稿.md','../图 文/索引.md'),'C:/库/图 文/索引.md')
  assert.equal(siblingPath('/库/文稿.md','../../外部.md'),'')
  assert.equal(siblingPath('\\\\server\\share\\文稿.md','../外部.md'),'')
  const {headings}=analyze('# Hello 世界\n\n# Hello 世界')
  assert.equal(findHeading(headings,'Hello 世界').line,1)
  assert.equal(findHeading(headings,'hello-世界-1').line,3)
  assert.match(await render(note,{exporting:true}),/href="\.\.\//)
  for (const invalid of ['%2froot.md','c%3a\\test.md','//network.md','bad%ZZ.md','%5c%5chost.md',
    'javascript:secret.md','https://abc.md','file:///note.md','bad.exe','bad%0d.md'])
    assert.equal(parseLocalLink(invalid),null,invalid)
})

test('external review preserves blank lines, permits independent edits and exact reloads',()=>{
  const d=compareLines('A\n旧\nB\nC\n','A\n新\nB\n新行\nC\n')
  assert.equal(d.changes.length,2)
  assert.equal(d.merge(new Set([1])),'A\n旧\nB\n新行\nC\n')
  for (const [original,other] of [
    ['','新'],['旧',''],['old\n','new'],['\n','\n\n'],['a\nb\nc','b\nc\nd'],
    ['A\nX\nB\nY\nC\n','A\nB\nC\n'],['A\nB','开始\nA\nB\n'],
    ['旧\n'.repeat(3000)+'中段\n结束','新\n'.repeat(3000)+'中段\n结尾']
  ]) {
    const diff=compareLines(original,other)
    assert.equal(diff.merge(new Set()),original)
    assert.equal(diff.merge(new Set(diff.changes.keys())),other)
  }
})

test('browser save checks actual contents even at identical size and modification time',async()=>{
  const doc={disk:'原文',text:'草稿',stamp:9,bytes:6,eol:'\n',
    handle:{getFile:async()=>new File(['修改'],'笔记.md',{lastModified:9})}}
  assert.equal((await diskUpdate(doc,true)).text,'修改')
  assert.equal(doc.disk,'原文')
  assert.equal(doc.text,'草稿')
})
