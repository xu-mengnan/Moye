import test from 'node:test'
import assert from 'node:assert/strict'
import {folderFromFiles, entries, openTabs, tabLabels} from '../src/workspace.js'

test('folder fallback only indexes selected text files and keeps equal names distinct', async () => {
  const files=['甲/笔记.md','乙/笔记.md','乙/说明.MDX','乙/插图.png','.git/log.md','3.txt','10.md',
    '说明.markdown','代码.js','../other.md','空目录/隐藏.bin'].map(path=>({webkitRelativePath:'资料/'+path}))
  const folder=folderFromFiles(files)
  assert.equal(folder.name,'资料')
  const top=await entries(folder)
  assert.deepEqual(top.map(e=>e.name),['甲','乙','3.txt','10.md','说明.markdown'])
  assert.equal((await entries(top[0]))[0].file,files[0])
  assert.equal((await entries(top[1]))[0].file,files[1])
  assert.equal((await entries(top[1])).length,2)
  assert.deepEqual(await entries(folderFromFiles([])),[])
})

test('directory handles load lazily and sort folders before numerically ordered notes', async () => {
  const doc={name:'第2章.mkd',kind:'file'}
  const archive={name:'文稿',kind:'directory',values(){throw Error('eager child access')}}
  const handle={async *values(){
    yield {name:'第10章.md',kind:'file'}
    yield {name:'忽略.mov',kind:'file'}
    yield doc
    yield archive
    yield {name:'.cache',kind:'directory'}
  }}
  const result=await entries({handle})
  assert.deepEqual(result.map(e=>e.name),['文稿','第2章.mkd','第10章.md'])
  assert.equal(result[0].handle,archive)
  assert.equal(result[1].handle,doc)
})

test('tabs retain order, ignore missing or duplicated ids and reopen a closed document only on demand', () => {
  const a={id:'a',text:'尚未保存'}, b={id:'b'}, c={id:'c'}
  const docs=[a,b,c]
  const saved=['b','missing','a','b']
  assert.deepEqual(openTabs(docs,saved,b),[b,a])
  assert.deepEqual(openTabs(docs,saved,c),[b,a,c])
  assert.deepEqual(openTabs(docs,['b'],b),[b])
  assert.deepEqual(docs,[a,b,c])
  assert.equal(a.text,'尚未保存')
  assert.deepEqual(openTabs(docs,['b'],a),[b,a])
})

test('duplicate tab titles include the shortest distinct parent suffix on all platforms', () => {
  const labels=tabLabels([
    {name:'笔记.md',path:'C:\\A\\资料\\笔记.md'},
    {name:'笔记.md',path:'D:\\B\\资料\\笔记.md'},
    {name:'笔记.md',relativePath:'收藏/笔记.md'},
    {name:'独立文档.md',path:'/Users/xyz/独立文档.md'}
  ])
  assert.deepEqual(labels,['笔记.md · A/资料','笔记.md · B/资料','笔记.md · 收藏','独立文档.md'])
})
