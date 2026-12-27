import test from 'node:test'
import assert from 'node:assert/strict'
import {Text,ChangeSet} from '@codemirror/state'
import {rankFiles,fuzzyScore} from '../src/quick-open.js'
import {places} from '../src/places.js'
import {walkWorkspace} from '../src/workspace-scan.js'

test('fuzzy search favors exact names and contiguous text, supports skipped Chinese characters and paths',()=>{
  const items=['接入说明.md','会话.md','接口设计.md','接口.md'].map((filename,i)=>({
    filename,searchPath:(i===1?'技术/服务/':'资料/')+filename,pinned:i===0
  }))
  assert.equal(rankFiles(items,'接设').items[0].filename,'接口设计.md')
  assert.equal(rankFiles(items,'接口.md').items[0].filename,'接口.md')
  assert.equal(rankFiles(items,'技术\\会话').items[0].filename,'会话.md')
  assert.equal(rankFiles(items,'').items[0].filename,'接入说明.md')
  assert.equal(rankFiles(items,'AAAA').count,0)
  assert.equal(rankFiles(items,'',2).items.length,2)
  assert.ok(fuzzyScore('hello.md','hello')>fuzzyScore('he-llo.md','hello'))
})

test('edit positions track actual changes, map over new lines, survive save, and never store draft contents',()=>{
  const db=new Map(),a={id:'a',text:'甲\n乙',version:'1'},b={id:'b',text:'一'}
  const storage=()=>places([a,b],key=>db.get(key),(key,value)=>db.set(key,structuredClone(value)))
  const state=storage()
  function edit(doc,from,insert,pos,to=from) {
    const before=Text.of(doc.text.split('\n')),changes=ChangeSet.of({from,to,insert},before.length)
    const after=changes.apply(before)
    state.changed(doc,changes,after,pos)
    doc.text=after.toString()
  }
  state.pin(a)
  edit(a,3,'稿',4)
  edit(a,4,'件',5)
  assert.equal(state.history().length,1)
  edit(b,1,'二',2)
  state.touch(a)
  assert.equal(state.history()[0].doc,b)
  // A path rewrite shifts older destinations but creates no new entry.
  edit(a,0,'新段\n',null)
  assert.deepEqual(state.history().map(x=>[x.doc.id,x.edit.line,x.edit.column]),[['b',1,3],['a',3,4]])
  a.version='2'
  state.written(a)
  state.flush()
  assert.doesNotMatch(JSON.stringify([...db]),/稿件|新段/)
  const restored=storage()
  assert.equal(restored.pinned(a),true)
  assert.equal(restored.history().length,2)
  assert.equal(restored.history()[1].edit.offset,8)
  a.version='external'
  assert.equal(restored.history().length,1)
  restored.remove(a)
  assert.equal(restored.pinned(a),false)
  restored.remove(b)
  assert.equal(storage().history().length,0)
})

test('filename traversal is bounded, skips invalid names and can stop without reading text',async()=>{
  const seen=[]
  const options={root:{id:3},entries:async f=>f.relative?[{name:'a.md'}]:
    [{name:'子',directory:true},{name:'..'},{name:'隐藏/x.md'},{name:'b.md'}],visit:i=>seen.push(i.relative)}
  const result=await walkWorkspace(options)
  assert.deepEqual(seen,['b.md','子/a.md'])
  assert.equal(result.files,2)
  assert.equal((await walkWorkspace({...options,limit:2})).limited,true)
  const partial=await walkWorkspace({...options,stopped:()=>true})
  assert.equal(partial.count,0)
  assert.equal(partial.stopped,true)
  let closed=false
  const interrupted=await walkWorkspace({...options,stopped:()=>closed,entries:async(folder,signal)=>{
    assert.equal(signal.aborted,false)
    closed=true
    assert.equal(signal.aborted,true)
    return [{name:'hidden.md'}]
  }})
  assert.equal(interrupted.files,0)
  assert.equal(interrupted.stopped,true)
})
