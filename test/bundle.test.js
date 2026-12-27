import test from 'node:test'
import assert from 'node:assert/strict'
import {unzipSync} from 'fflate'
import {planBundle,archiveBytes,bundleTitle,fromDataURL} from '../src/markdown-bundle.js'
import {decodeDocument} from '../src/markdown.js'

const png='data:image/png;base64,iVBORw0KGgo='
const never=()=>assert.fail('not an actual local image')
test('portable ZIP contains the edited document and referenced assets only, preserving syntax and EOLs',async()=>{
  const raw='\ufeff---\r\ncover: ![x](ignore.png)\n---\r\n# 🍀\n\n'+
    '![图](<目录/图 #1.png> "说明")\r\n\r\n![图][封面]\n\n[封面]: 图/封面.png#局部\n\n'+
    '![内嵌]('+png+')\n\n[文档](另一个.md)\n\n~~~markdown\n![图](x.png)\n~~~\n'
  const input=raw.replace('图 #1','图 %231')
  const data=decodeDocument(new TextEncoder().encode(input),true)
  const doc={...data,name:'笔记 #1.md',path:'C:/private/笔记 #1.md',id:'private'}
  const plan=await planBundle(doc,{read:async relative=>{
    assert.ok(['目录/图 #1.png','图/封面.png'].includes(relative))
    return {bytes:new Uint8Array([relative.length]),extension:'png'}
  }})
  const zip=unzipSync(archiveBytes(plan))
  assert.deepEqual(Object.keys(zip),['笔记 #1.md','笔记 #1.assets/图 #1.png','笔记 #1.assets/封面.png','笔记 #1.assets/图片-1.png'])
  const text=Buffer.from(zip['笔记 #1.md']).toString()
  assert.equal(text,input.replace('目录/图 %231.png','./笔记%20%231.assets/图%20%231.png')
    .replace('图/封面.png','./笔记%20%231.assets/封面.png').replace(png,'./笔记%20%231.assets/图片-1.png'))
  assert.equal(doc.raw,input)
  assert.deepEqual(zip['笔记 #1.assets/图片-1.png'],fromDataURL(png).bytes)
})

test('relative paths, repeated data and duplicate basenames are deduplicated without overwriting', async()=>{
  const reads=[]
  const text='![a](../a/One.png?v=1#ok)\n![a](../a/One.png)\n![b](b/one.png)\n![c](else.png)\n\n'+
    '段落[^图]\n\n[^图]: ![脚注](图&#32;片.png)\n'
  const plan=await planBundle({name:'../文档.txt',text,raw:'旧稿',bom:true,eol:'\r\n'},
    {read:async relative=>{
      reads.push(relative)
      return {bytes:new Uint8Array([relative==='b/one.png'?2:1]),extension:'png'}
    }})
  assert.deepEqual(reads,['../a/One.png','b/one.png','else.png','图 片.png'])
  assert.equal(plan.assets.length,2)
  assert.equal(plan.updated,5)
  assert.equal(plan.assets[1].path,'-文档.assets/one-2.png')
  const zip=unzipSync(archiveBytes(plan))
  assert.ok(Object.keys(zip).every(s=>!s.startsWith('/') && !s.split('/').includes('..') && !s.includes('\\')))
  const markdown=Buffer.from(plan.markdown).toString()
  assert.match(markdown,/^\ufeff!\[a\]\(\.\/-文档.assets\/One.png\?v=1#ok\)\r\n/)
  assert.match(markdown,/脚注\]\(\.\/-文档.assets\/One.png\)/)
  assert.ok(!markdown.includes('旧稿'))
})

test('missing images and remote URLs remain unchanged, embedded artwork is handled, and cancellation stops reading',async()=>{
  const text='![a](https://example.org/a.png)\n![b](不存在.png)\n![c](moye://mountains)\n\na'
  const plan=await planBundle({name:'con.md',text},{read:async()=>{throw Error('缺图')},cover:async()=>png})
  assert.deepEqual(plan.missing,[{source:'不存在.png',why:'缺图'}])
  assert.equal(plan.remote,1)
  assert.equal(plan.title,'_con')
  assert.equal(Buffer.from(plan.markdown).toString(),text.replace('moye://mountains','./_con.assets/封面.png'))
  await assert.rejects(planBundle({name:'a.md',text},{read:never,progress:()=>{throw Error('stopped')}}),/stopped/)
  assert.equal(bundleTitle('..\\..\\文档.md').includes('\\'),false)
  assert.ok(bundleTitle('NUL.doc.md').startsWith('_'))
})

test('portable bundles deduplicate in a local WebView without SubtleCrypto and flag invalid embedded data',async()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'crypto')
  Object.defineProperty(globalThis,'crypto',{value:{},configurable:true})
  try {
    const text='![a](a.png) ![b](b.png) ![c](c.png) ![d](data:image/png;base64,A)'
    const plan=await planBundle({name:'例.md',text},{read:async path=>({
      bytes:new Uint8Array([0,path==='b.png'?2:1]),extension:'png'
    })})
    assert.equal(plan.assets.length,2)
    assert.deepEqual(plan.assets[0].sources,['a.png','c.png'])
    assert.equal(plan.missing[0].source,'嵌入图片 1')
    assert.ok(Buffer.from(plan.markdown).toString().endsWith('![d](data:image/png;base64,A)'))
  } finally {
    if (original) Object.defineProperty(globalThis,'crypto',original)
    else delete globalThis.crypto
  }
})
