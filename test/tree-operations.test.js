import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createInBrowser,inside,parentPath,validName} from '../src/tree-operations.js'

test('new document names and directory moves stay relative and preserve extensions',()=>{
  assert.equal(validName('新建 笔记',false),'新建 笔记.md')
  assert.equal(validName('备忘',false,'.txt'),'备忘.txt')
  assert.equal(validName('文件夹',true),'文件夹')
  assert.equal(validName('文章.MDX',false),'文章.MDX')
  for(const name of ['','..','..\\a','a/b',' file','file ','C:folder','CON','COM¹.md','x.','x|y','.hidden','nul.txt']) {
    assert.throws(()=>validName(name,true),name)
    assert.throws(()=>validName(name,false),name)
  }
  assert.throws(()=>validName('example.exe',false))
  assert.ok(inside('a/b/c','a/b'))
  assert.ok(!inside('a/b2','a/b'))
  assert.equal(parentPath('a/b'),'a')
  assert.equal(parentPath('a'),'')
})

test('browser requests permission only on create and never overwrites or removes',async()=>{
  const actions=[]
  let permission='denied'
  const folder={handle:{
    async requestPermission(options){ assert.equal(options.mode,'readwrite');return permission },
    async *values(){yield {name:'First.md',kind:'file'}},
    async getFileHandle(name,options){actions.push(['file',name,options]);return {name}},
    async getDirectoryHandle(name,options){actions.push(['dir',name,options]);return {name}}
  }}
  await assert.rejects(createInBrowser({},'no.md',false),/只读/)
  await assert.rejects(createInBrowser(folder,'new.md',false),/权限/)
  permission='granted'
  await assert.rejects(createInBrowser(folder,'first.MD',false),/同名/)
  assert.deepEqual(actions,[])
  await createInBrowser(folder,'新目录',true)
  await createInBrowser(folder,'新文件.md',false)
  assert.deepEqual(actions,[['dir','新目录',{create:true}],['file','新文件.md',{create:true}]])
})
