import { test } from 'node:test'
import assert from 'node:assert/strict'
import { relocationPlan } from '../src/relocation.js'
import { pendingEdits } from '../src/native.js'

test('folder moves preserve typed buffers, recovered drafts, view state and path boundaries',()=>{
  const note={id:'a',path:'C:/笔记/甲/子目录/One.md',name:'One.md',text:'改动',disk:'原文',version:'v1',loaded:true,state:{}}
  const unloaded={path:'c:\\笔记\\甲\\旧稿.md',text:'草稿',dirty:true}
  const recovery={name:'恢复副本',imageBase:'C:/笔记/甲/原稿.md'}
  const other={path:'C:/笔记/甲乙/One.md'}
  const {moved,displaced}=relocationPlan([note,unloaded,recovery,other],'C:\\笔记\\甲','C:\\备份\\新位置',true)
  assert.deepEqual(displaced,[])
  assert.equal(moved.length,3)
  const state=note.state
  for (const {doc,changes} of moved) Object.assign(doc,changes)
  assert.equal(note.path,'C:\\备份\\新位置\\子目录\\One.md')
  assert.equal(note.state,state)
  assert.equal(note.version,'v1')
  assert.equal(note.text,'改动')
  assert.equal(pendingEdits(note),true)
  assert.equal(unloaded.path,'C:\\备份\\新位置\\旧稿.md')
  assert.equal(pendingEdits(unloaded),true)
  assert.equal(recovery.imageBase,'C:\\备份\\新位置\\原稿.md')
  assert.equal(recovery.name,'恢复副本')
  assert.equal(other.path,'C:/笔记/甲乙/One.md')
})

test('file rename flags stale destination buffers and leaves unrelated paths alone',()=>{
  const doc={path:'/w/old.md',name:'old.md'}
  const stale={path:'/w/new.md',text:'未保存'}
  const other={path:'/w/Old.md'}
  const {moved,displaced}=relocationPlan([doc,stale,other],doc.path,'/w/new.md',false)
  assert.deepEqual(displaced,[stale])
  assert.deepEqual(moved,[{doc,changes:{path:'/w/new.md',name:'new.md'}}])
  assert.equal(stale.text,'未保存')
})
