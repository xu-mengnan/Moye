import {test} from 'node:test'
import assert from 'node:assert/strict'
import {documentLinks} from '../src/asset-references.js'
import {applyReferences,linkChanges,planReferences,rewrite} from '../src/asset-moves.js'
import {checkLinks} from '../src/link-check.js'
import {markdownTools} from '../src/markdown.js'
import {parseLocalLink} from '../src/links.js'

const {analyze}=markdownTools(()=>'')
test('parse only active document links and map exact original spans in notes and reference definitions',()=>{
  const md=['---','url: [隐藏](未使用.md)','---','[显式](资料/Go%20笔记.md?v=2#小节 "题")',
    '[一][a] [二][a] [b][] [c]','[![图片](图.png)](跳转.md) [网址](https://test.md) [文内](#标题)',
    '![图片](图.md) $[数学](m.md)$ '+String.fromCharCode(96)+'[示例](x.md)'+String.fromCharCode(96),
    '','~~~md','[样例](代码.md)','~~~','','[a]: <a b.md#章节> "说明"','[b]: ../b.md','[c]: c.md',
    '[未用]: unused.md','','注释[^1]','','[^1]: [引用](d&#32;e.md)','',
    '    续段 [链接](more.md#细节)','','[^隐藏]: [隐藏](skip.md)'].join('\n')
  const list=documentLinks(md)
  assert.deepEqual(list.map(l=>l.relative),['资料/Go 笔记.md','跳转.md','','a b.md','../b.md','c.md','d e.md','more.md'])
  assert.equal(list[0].part,'资料/Go%20笔记.md')
  assert.equal(list[0].anchor,'小节')
  assert.deepEqual(parseLocalLink('含%23号.md?x=2#API'),{path:'含#号.md',anchor:'API'})
  for (const item of list) assert.equal(md.slice(item.from,item.to),item.url)
})

test('rename inbound references, move outgoing references and preserve query, fragment and title bytes',()=>{
  const src='[读](./旧&#32;稿.md?raw=1#API "详情")\n[副本](旧%20稿.md#第一节)\n[同名](子/旧%20稿.md)\n[跳转](#章节)'
  const file='D:\\文档\\入口.md',from='D:\\文档\\旧 稿.md',to='D:\\文档\\新 #1(例).md'
  const changes=linkChanges(src,file,file,from,to,false,'D:/文档')
  assert.equal(rewrite(src,changes),src.replace('./旧&#32;稿.md','./新%20%231%28例%29.md')
    .replace('(旧%20稿.md','(./新%20%231%28例%29.md'))
  const note='[另篇](./入口.md#目录) [自己](旧%20稿.md) [越界](../私有.md) [文内](#标题)'
  const changed=linkChanges(note,from,'D:/文档/档案/新.md',from,'D:/文档/档案/新.md',false,'D:/文档')
  assert.equal(rewrite(note,changed),'[另篇](../入口.md#目录) [自己](./新.md) [越界](../私有.md) [文内](#标题)')
  const inner='[一起](./子/页.md) [跨目录](../入口.md) [代码](https://example.org)'
  assert.equal(rewrite(inner,linkChanges(inner,'/书/旧/文.md','/书/归档/旧/文.md','/书/旧','/书/归档/旧',true,'/书')),
    inner.replace('../入口','../../入口'))
  assert.deepEqual(linkChanges('[另一个](子树/a.md)','/书/首页.md','/书/首页.md','/书/子','/书/新',true,'/书'),[])
})

test('one plan for disk and draft updates only approved paths with conflict checks at commit',async()=>{
  const raw='\ufeff[文](旧.md#你好)\r\n[引用][a]\n\n[a]: 旧.md "标题"\r\n'
  const doc={name:'入口.md',path:'/docs/入口.md',loaded:true,text:'[草稿](旧.md)\n本地未保存',version:'v1',raw}
  const docs=[doc],root={id:5,path:'/docs'}
  const files={'入口.md':raw,'旧.md':'# 你好','旁支.md':'[引用](旧.md)'}
  const writes=[]
  const send=async(cmd,args)=>{
    if (cmd==='workspace_entries') return Object.keys(files).map(name=>({name}))
    if (cmd==='workspace_text') return files[args.relative]
    if (cmd==='workspace_open') return '/docs/'+args.relative
    if (cmd==='peek_doc') return {text:files[args.path.slice(6)],version:'v1'}
    if (cmd==='save_rebased') {writes.push(args);return {...args,version:'v2'}}
    throw Error(cmd)
  }
  const plan=await planReferences({root,old:'旧.md',target:'新.md',docs},send)
  assert.equal(plan.jobs.length,2)
  assert.deepEqual(plan.jobs[0].rows.map(r=>[r.line,r.draft]),[[1,false],[4,false],[1,true]])
  const apply=(doc,changes,text,dirty)=>{assert.ok(dirty);doc.text=text}
  const params={from:'/docs/旧.md',to:'/docs/新.md',docs,apply}
  const draft=doc.text
  doc.text='再次修改'
  const skipped=await applyReferences({...plan,jobs:plan.jobs.slice(0,1)},params,send)
  assert.equal(skipped.failures.length,1)
  assert.equal(writes.length,0)
  doc.text=draft
  const result=await applyReferences({...plan,jobs:plan.jobs.slice(0,1)},params,send)
  assert.deepEqual(result,{savedCount:1,failures:[]})
  assert.equal(writes.length,1)
  assert.equal(writes[0].text,raw.replaceAll('旧.md','./新.md'))
  assert.equal(doc.text,'[草稿](./新.md)\n本地未保存')
  assert.equal(doc.disk,'[文](./新.md#你好)\n[引用][a]\n\n[a]: ./新.md "标题"\n')
  assert.equal(doc.version,'v2')
})

test('read-only checker recognizes anchors, shadowing drafts, missing sections, literal paths and incomplete scans',async()=>{
  const files={'A.md':'# 甲\n\n[一](B.md#API-1) [二](B.md#不存在) [三](x.md) [外部](../x.md) [内](#甲) [失效](#错)\n\n![缺图](nothing.png)',
    'B.md':'# Disk','C.md':'[不检查](https://example.org/page.md)'}
  const options={root:{name:'测试'},entries:async()=>Object.keys(files).map(name=>({name})),
    buffers:[{relative:'B.md',doc:{text:'# API\n# API'}}],read:async i=>files[i.relative],
    analyze,key:k=>k}
  const result=await checkLinks(options)
  assert.equal(result.links,6)
  assert.deepEqual(result.issues.map(i=>[i.query,i.kind]),[['B.md#不存在','heading'],['x.md','file'],['../x.md','unchecked'],['#错','heading']])
  for(const hit of result.issues) {
    const line=files[hit.item.relative].split('\n')[hit.line-1]
    assert.equal(line.slice(hit.column-1,hit.column-1+hit.length),hit.query)
  }
  const partial=await checkLinks({...options,limit:1})
  assert.ok(partial.limited)
  assert.equal(partial.issues.filter(i=>i.kind==='file').length,0)
  const current=await checkLinks({...options,root:null,current:{name:'A.md',text:files['A.md']}})
  assert.equal(current.issues.filter(i=>i.kind==='heading').length,1)
})
