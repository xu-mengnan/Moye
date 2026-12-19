import {test} from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as tick} from 'node:timers/promises'
import {autoSave,writeBack} from '../src/autosave.js'
import {diskUpdate} from '../src/external.js'

const file=()=>({id:'note',name:'随记.md',path:'D:/随记.md',version:'v1',loaded:true,
  disk:'原文',text:'新稿\n🌳',eol:'\r\n',bom:true})
const schedule=options=>autoSave({enabled:()=>true,blocked:()=>false,delay:0,
  committed:()=>{},failed:()=>{},status:()=>{},...options})

test('new browser drafts accept default LF, while changes to mixed EOLs are detected',async()=>{
  let text='一\n二'
  const handle={getFile:async()=>new File([text],'新稿.md',{lastModified:1})}
  const doc={handle,disk:text}
  assert.equal(await diskUpdate(doc,true),null)
  doc.raw=text='一\r\n二\n三'
  doc.eol='\r\n'
  doc.disk='一\n二\n三'
  assert.equal(await diskUpdate(doc,true),null)
  text='一\r\n二\r\n三'
  assert.equal((await diskUpdate(doc,true)).raw,text)
})

test('only an enabled edit of an existing file can start a background write',async()=>{
  const calls=[]
  let enabled=false
  const auto=schedule({enabled:()=>enabled,write:doc=>{calls.push(doc);return {disk:doc.text}}})
  const doc=file()
  auto.schedule(doc)
  enabled=true
  await tick(0)
  for (const change of [{loaded:false},{version:null},{path:null},{disk:doc.text},{text:''},{text:' \n'}])
    auto.schedule({...doc,...change})
  auto.schedule(doc)
  auto.stop()
  const renamed=file()
  auto.schedule(renamed)
  renamed.path='D:/新位置.md'
  const external={...file(),external:{version:'v2'}}
  auto.schedule(external)
  await tick(0)
  assert.equal(auto.state(external)[0],'自动保存暂停')
  assert.deepEqual(calls,[])
  auto.schedule(doc)
  doc.text='第二次编辑'
  auto.schedule(doc)
  await tick(0)
  assert.equal(calls.length,1)
  assert.equal(doc.disk,'第二次编辑')
})

test('in-flight save keeps newer input and undoing to the old disk version queued',async()=>{
  let finish
  const calls=[]
  const auto=schedule({write:snapshot=>{
    calls.push([snapshot.text,snapshot.version])
    return new Promise(resolve=>{finish=()=>resolve({disk:snapshot.text,version:'v'+(calls.length+1)})})
  }})
  const doc=file()
  auto.schedule(doc)
  await tick(0)
  assert.ok(doc.writing)
  doc.text='原文'
  auto.schedule(doc)
  finish()
  await auto.pending(doc)
  assert.equal(doc.disk,'新稿\n🌳')
  assert.equal(doc.text,'原文')
  assert.equal(doc.dirty,true)
  await tick(0)
  finish()
  await auto.pending(doc)
  assert.equal(doc.dirty,false)
  assert.deepEqual(calls,[['新稿\n🌳','v1'],['原文','v2']])
})

test('a conflict or restore suspends new automatic writes until a manual save',async()=>{
  let calls=0
  const doc=file(), auto=schedule({write:async()=>{calls++;throw Error('CONFLICT')}})
  auto.schedule(doc)
  await tick(0)
  assert.match(auto.state(doc)[2],/原文件已变化/)
  doc.text='编辑后'
  auto.schedule(doc)
  await tick(0)
  assert.equal(calls,1)
  assert.equal(doc.disk,'原文')
  assert.equal(doc.writing,false)
  auto.manual(doc)
  auto.schedule(doc)
  auto.pause(doc,'恢复前')
  await tick(0)
  assert.equal(calls,1)
  auto.manual(doc)
  auto.schedule(doc)
  await tick(0)
  assert.equal(calls,2)
})

test('native automatic write uses the original path, version, BOM and CRLF, never Save As',async()=>{
  let calls=0
  const doc=file()
  await assert.rejects(writeBack(doc,null,async (command,args)=>{
    calls++
    assert.equal(command,'save_doc')
    assert.equal(args.asNew,false)
    assert.equal(args.path,doc.path)
    assert.equal(args.text,'\ufeff新稿\r\n🌳')
    assert.equal(args.version,'v1')
    throw Error('CONFLICT')
  }),/CONFLICT/)
  assert.equal(calls,1)
})

test('browser background writes never request permission and abort if the file changes during staging',async()=>{
  let disk='原文',permission='prompt',staged,closed=0,aborted=0
  const handle={
    name:'稿.md',
    queryPermission:async({mode})=>{assert.equal(mode,'readwrite');return permission},
    getFile:async()=>new File([disk],'稿.md',{lastModified:42}),
    createWritable:async()=>({
      write:async data=>{staged=data;disk='他人'},
      abort:async()=>{aborted++},
      close:async()=>{closed++;disk=staged}
    })
  }
  const doc={handle,text:'新稿',disk,eol:'\n',stamp:42,bytes:6}
  const portable=async text=>text
  await assert.rejects(writeBack(doc,portable),/权限/)
  assert.equal(staged,undefined)
  permission='granted'
  await assert.rejects(writeBack(doc,portable),/CONFLICT/)
  assert.equal(disk,'他人')
  assert.equal(closed,0)
  assert.equal(aborted,1)
  staged=undefined
  await assert.rejects(writeBack(doc,portable),/CONFLICT/)
  assert.equal(staged,undefined)
  doc.disk=disk
  const result=await writeBack(doc,portable)
  assert.equal(result.disk,'新稿')
  assert.equal(disk,'新稿')
  assert.equal(closed,1)
})
