import {test} from 'node:test'
import assert from 'node:assert/strict'
import {needsSave,toPrune} from '../src/history.js'

test('exit distinguishes new writing, samples, empty notes, adopted files and restored edits',()=>{
  assert.equal(needsSave({text:'示例'}),false)
  assert.equal(needsSave({text:'',changedDraft:true}),false)
  assert.equal(needsSave({text:'尚未落盘',changedDraft:true}),true)
  assert.equal(needsSave({path:'note.md',dirty:true}),true)
  assert.equal(needsSave({path:'note.md',loaded:true,text:'x',disk:'x',changedDraft:true}),false)
  assert.equal(needsSave({handle:{},disk:'x',text:'y'}),true)
})
test('retention enforces both document and global limits, newest first',()=>{
  const rows=['a','a','a','b','c'].map((doc,key)=>({doc,key,size:5}))
  assert.deepEqual(toPrune(rows,15,2),[2,4])
  assert.deepEqual(toPrune(rows,100,1),[1,2])
  assert.deepEqual(toPrune(rows),[])
})
