import {test} from 'node:test'
import assert from 'node:assert/strict'
import {backupCandidates,encodeBackup,decodeBackup,restoredDrafts,maxBytes} from '../src/backup.js'
import {draft,library} from '../src/library.js'
import {encodeDocument} from '../src/markdown.js'
import {compareLines} from '../src/comparison.js'

const asFile=text=>new File([text],'草稿.moye.json')
const row={name:'随笔.md',text:'# 草稿 🌳\n![](data:image/png;base64,AAAA)\n',edited:42,bom:true,eol:'\r\n'}

test('backup excludes clean paths and untouched examples and preserves empty pending edits',()=>{
  const empty={...row,path:'a.md',dirty:true,text:''}
  const browser={...row,handle:{},disk:'旧稿'}
  const desktop={...row,path:'D:/稿.md',loaded:true,disk:'旧文'}
  const sample={...row,id:'sample-0',changedDraft:true}
  const drafts=[empty,browser,desktop,sample,row]
  assert.deepEqual(backupCandidates([...drafts,{...row,path:'a.md',dirty:false,text:''},
    {...row,handle:{},disk:row.text},{...row,id:'sample-1'},draft('空.md')]),drafts)
})

test('portable backups round trip formatting and embedded images without granting file access',async()=>{
  const extra={path:'D:/私人/随笔.md',relativePath:'私人/随笔.md',handle:{},id:'override',disk:'旧稿',
    imageBase:'D:/私人/目录',version:'v1',rev:9,photoRefs:['private']}
  const encoded=encodeBackup([{...row,...extra}])
  assert.ok(!encoded.includes('私人') && !encoded.includes('旧稿'))
  const input=JSON.parse(encoded)
  Object.assign(input.documents[0],extra)
  const parsed=await decodeBackup(asFile(JSON.stringify(input)))
  assert.deepEqual(parsed,[row])
  const [one,two]=restoredDrafts([...parsed,...parsed],[row])
  assert.equal(one.name,'随笔（恢复）.md')
  assert.equal(two.name,'随笔（恢复 2）.md')
  assert.equal(encodeDocument(one),'\ufeff'+row.text.replaceAll('\n','\r\n'))
  assert.notEqual(one.id,two.id)
  assert.notEqual(one.id,extra.id)
  assert.ok(one.changedDraft && !one.path && !one.handle && !one.imageBase && !one.version)
})

test('malformed, unsupported, oversized or partially broken backups are rejected as one batch',async()=>{
  const input=JSON.parse(encodeBackup([row]))
  for (const wrong of ['{',new Uint8Array([255]),'null','{}',JSON.stringify({...input,version:2}),
    ...[null,{...row,text:null},{...row,text:'ABC\0'},{...row,eol:'xx'},{...row,bom:'true'}]
      .map(bad=>JSON.stringify({...input,documents:[row,bad]}))])
    await assert.rejects(decodeBackup(asFile(wrong)),/无法识别/)
  await assert.rejects(decodeBackup({size:maxBytes+1}),/64 MiB/)
  assert.throws(()=>encodeBackup(Array(1001).fill(row)),/1,000/)
})

test('localStorage fallback rolls back only its new keys when a batch hits quota',async()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const storage=new Map()
  let available=Infinity
  try {
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem:key=>storage.get(key)??null,
      setItem(key,value){if (available--<=0) throw Error('quota');storage.set(key,value)},
      removeItem:key=>storage.delete(key)
    }})
    const store=await library(()=>{},()=>{})
    const before=[...storage],n=store.docs.length
    const batch=restoredDrafts([row,row],store.docs)
    available=1
    await assert.rejects(store.restore(batch),/quota/)
    assert.deepEqual([...storage],before)
    assert.equal(store.docs.length,n)
    available=2
    const saved=await store.restore(batch)
    assert.equal(store.docs.length,n+2)
    assert.equal(saved[0].rev,1)
    assert.deepEqual(store.docs.slice(0,2),saved)
  } finally {
    if (previous) Object.defineProperty(globalThis,'localStorage',previous)
    else delete globalThis.localStorage
  }
})

test('history comparison of excessive line counts stays reversible without truncation',()=>{
  const text='\n'.repeat(150000)+'结尾'
  const result=compareLines('之前',text)
  assert.equal(result.changes.length,1)
  assert.equal(result.merge(new Set()),'之前')
  assert.equal(result.merge(new Set([0])),text)
})
