import test from 'node:test'
import assert from 'node:assert/strict'
import {matches,scan} from '../src/workspace-search.js'
import {localRelative,linkTarget} from '../src/workspace-state.js'

test('workspace links use a single decoded path, reject escapes and preserve literal percent signs',()=>{
  assert.equal(localRelative('D:\\课本','d:/课本/甲/笔记.md'),'甲/笔记.md')
  assert.equal(localRelative('D:\\课本','d:/课本2/甲/笔记.md'),'')
  assert.equal(localRelative('/Users/甲','/Users/甲/../其他/随笔.md'),'')
  assert.equal(localRelative('/','/笔记.md'),'笔记.md')
  assert.equal(linkTarget('技术/索引.md','../整理/数据 1.md'),'整理/数据 1.md')
  assert.equal(linkTarget('技术/索引.md','.\\读书%20记录.MD'),'技术/读书%20记录.MD')
  assert.equal(linkTarget('技术/索引.md','./甲/../笔记.md'),'技术/笔记.md')
  assert.throws(()=>linkTarget('','./文档.md'),{code:'WORKSPACE_REQUIRED'})
  for (const path of ['../外部.md','E:\\外部.md','/根目录.md','\\\\主机\\文件.md','.git/说明.md','foo:stream.md']) {
    assert.throws(()=>linkTarget('索引.md',path),{code:'WORKSPACE_REQUIRED'})
  }
  assert.throws(()=>linkTarget('索引.md','图.png'),/文档/)
})

test('literal matches preserve UTF-16 columns, case and adjacent text even for wide Unicode',()=>{
  const text='首行\n\n  😀İ.+[ABC]后文.+[abc]\n末尾'
  const hits=[...matches(text,'.+[abc]')]
  assert.equal(hits.length,2)
  assert.deepEqual(hits[0],{
    line:3,column:6,length:7,query:'.+[ABC]',before:'  😀İ',after:'后文.+[abc]'
  })
  assert.equal(hits[1].column,15)
  assert.equal([...matches(text,'.+[abc]',true)].length,1)
  assert.equal([...matches('甲'.repeat(250)+'字'+'乙'.repeat(200),'字')][0].before.length,37)
  assert.equal([...matches(text,'')].length,0)
})

test('unwritten drafts shadow files and errors are reported without blocking other hits',async()=>{
  const hits=[], files=[]
  const stats=await scan({
    source:{id:8,name:'资料'}, signal:new AbortController().signal, query:'目标',
    buffers:[{relative:'篇章/笔记.MD',doc:{text:'目标·本地'}},{doc:{name:'新稿.md',text:'目标·草稿'}}],
    key:name=>name.toLowerCase(),
    entries:async folder=>folder.relative ?
      [{name:'笔记.md'},{name:'阅读.md'}] : [{name:'篇章',directory:true},{name:'损坏.md'}],
    read:async item=>{
      assert.equal(item.id,8)
      files.push(item.relative)
      if (item.relative==='损坏.md') throw Error('无法打开')
      return '甲\n乙\n目标·磁盘'
    },
    found:hit=>hits.push(hit),
  })
  assert.deepEqual(files,['损坏.md','篇章/阅读.md'])
  assert.deepEqual(hits.map(h=>h.after),['·本地','·草稿','·磁盘'])
  assert.equal(hits.at(-1).line,3)
  assert.equal(stats.skipped,1)
  assert.equal(stats.files,3)
  assert.deepEqual(stats.errors,['损坏.md · 无法打开'])
})

test('search result and traversal limits stop additional reads, superseded requests cannot append',async()=>{
  const controller=new AbortController()
  const common={
    source:{name:'资料'}, buffers:[], signal:controller.signal, key:name=>name, query:'目录',
    entries:async()=>[{name:'甲.md'},{name:'乙.md'}],
    read:async()=> '目录\n目录',
    found:()=>{}
  }
  const capped=await scan({...common,limit:1})
  assert.equal(capped.hits,1)
  assert.match(capped.limited,/前 1 处/)
  const short=await scan({...common,entryLimit:1})
  assert.equal(short.files,1)
  assert.match(short.limited,/超过 1 项/)
  let reads=0
  const cancelled=await scan({...common,read:async()=>{reads++;controller.abort();return '目录'}})
  assert.equal(reads,1)
  assert.equal(cancelled.hits,0)
})
