import test from 'node:test'
import assert from 'node:assert/strict'
import { documentImages } from '../src/native.js'
import { confirmImages, missingImages, saveWithAssets } from '../src/assets.js'
import { images } from '../src/asset-references.js'
import { imageChanges, repairMovedImages } from '../src/asset-moves.js'

const never=()=>assert.fail('Unexpected call')
const identity=value=>value
const png='data:image/png;base64,iVBORw0KGgo='
const picture='![图](图/甲%23乙.png?crop=1#part "标题")'

test('explicit retry and export recheck cached misses and stale successes',async()=>{
  let available=false, count=0
  const resolver=documentImages('/a.md',()=>{},async(command,args)=>{
    assert.equal(command,'image')
    assert.equal(args.relative,'图/甲#乙.png')
    count++
    if (!available) throw Error('missing')
    return png
  })
  const doc={text:picture+'\n\n'+picture,images:resolver}
  assert.deepEqual(await missingImages(doc),['图/甲#乙.png'])
  available=true
  await resolver.retry()
  assert.equal(resolver.resolve('图/甲%23乙.png'),png)
  await resolver.retry()
  assert.equal(count,2)
  assert.equal(await confirmImages(doc,never,()=>doc),true)
  available=false
  assert.equal(await confirmImages(doc,async(_,body)=>{assert.match(body,/图\/甲#乙\.png/);return null},()=>doc),false)
  assert.equal(await confirmImages(doc,async()=>({}),()=>doc),true)
  assert.equal(await confirmImages(doc,async()=>{doc.text='edited';return {}},()=>doc),false)
  resolver.dispose()
})

test('extract real inline and reference-style images only; keep code, YAML and formula examples intact',()=>{
  const md='---\ncover: ![ignore](1.png)\n---\n\n'+
    '~~~md\n![ignore](x.png)\n~~~\n\n\`![text](x.png)\`\n\n$![z](a.png)$\n\n'+
    '[normal](a.md)\n\n![名称][徽标]\n\n![徽标][]\n\n[徽标]: <图/小 样.png> "标题"\n\n'+
    '[ordinary]: other.md\n\n![图](a\\(1\\).png)'
  const refs=images(md)
  assert.deepEqual(refs.map(r=>r.relative),['图/小 样.png','a(1).png'])
  assert.equal(md.slice(refs[0].from,refs[0].to),'图/小 样.png')
})

test('footnote assets use original positions and ignore code, hidden notes and embedded images',async()=>{
  const text=[
    '说明[^图]和补充[^图]','','[^图]: 🍀 ![首行](图/甲.png)','','    ![续段](<图/乙 2.jpg>)',
    '\t![共享][徽标]','','    ~~~md','    ![示例](不要改.png)','    ~~~','',
    '        ![缩进代码](不移动.png)','','    ![内嵌]('+png+')','','[^未用]: ![图](未使用.png)',
    '','~~~md','[^图]: ![图](围栏内.png)','~~~','','![正文][徽标]','','[徽标]: 图/共享.png'
  ].join('\n')
  assert.deepEqual(await missingImages({text}),['图/甲.png','图/乙 2.jpg','图/共享.png'])
  const edits=imageChanges(text,'/书/a.md','/书/b/a.md','/书/a.md','/书/b/a.md',false)
  assert.deepEqual(edits.map(({from,to})=>text.slice(from,to)),['图/甲.png','图/乙 2.jpg','图/共享.png'])
  assert.deepEqual(edits.map(e=>e.insert),['../图/甲.png','../图/乙%202.jpg','../图/共享.png'])
})

test('move and Save As keep numeric entities in the path and preserve actual query and fragment suffixes',async()=>{
  const text='插图[^1]\n\n[^1]: ![图](图&#32;1.png?width=2#part)\n\n    ![图](图&#x20;2.png&#35;区域)'
  const paths=['图&#32;1.png','图&#x20;2.png']
  assert.deepEqual(await missingImages({text}),['图 1.png','图 2.png'])
  const edits=imageChanges(text,'/书/a.md','/书/b/a.md','/书/a.md','/书/b/a.md',false)
  assert.deepEqual(edits.map(({from,to})=>text.slice(from,to)),paths)
  assert.deepEqual(edits.map(e=>e.insert),['../图%201.png','../图%202.png'])
  const doc={name:'a.md',path:'/书/a.md',version:'v1',text,bom:true,eol:'\r\n'}
  const next=text.replace(paths[0],'./1.png').replace(paths[1],'./2.png')
  const result=await saveWithAssets(doc,true,identity,never,'folder',async(command,args)=>{
    const data=Buffer.from(args.text)
    assert.deepEqual(args.copySpans.map(({span})=>data.subarray(...span).toString()),paths)
    return {name:'a.md',path:'/书/b/a.md',version:'v2',text:'\ufeff'+next.replaceAll('\n','\r\n'),
      replacements:['./1.png','./2.png']}
  })
  assert.equal(result.disk,next)
})

test('Save As passes only selected path bytes after a BOM, non-ASCII, emoji and CRLF',async()=>{
  const text='🍀\n\n'+picture+'\n\n![插图](<图片 A.png>)\n\n![外链](https://example.com/img.png)\n\n![示例]('+png+')'
  const doc={name:'a.md',path:'/docs/a.md',version:'base',text,bom:true,eol:'\r\n'}
  const changed=text.replace('图/甲%23乙.png','./b.assets/1.png').replace('图片 A.png','./b.assets/2.png')
  const result=await saveWithAssets(doc,true,identity,never,'embed',async(command,args)=>{
    assert.equal(command,'save_doc')
    assert.equal(args.assetSpans,undefined)
    const data=Buffer.from(args.text)
    assert.deepEqual(args.copySpans.map(({span})=>data.subarray(...span).toString()),['图/甲%23乙.png','图片 A.png'])
    assert.deepEqual(args.copySpans.map(p=>p.relative),['图/甲#乙.png','图片 A.png'])
    return {name:'b.md',path:'/backup/b.md',version:'v2',text:'\ufeff'+changed.replaceAll('\n','\r\n'),
      replacements:['./b.assets/1.png','./b.assets/2.png']}
  },async()=>({copy:'on'}))
  assert.equal(result.disk,changed)
  assert.equal(result.changes.length,2)
  assert.equal(doc.text,text)
  assert.equal(await saveWithAssets(doc,true,identity,never,'folder',never,async()=>null),null)
  await saveWithAssets(doc,true,identity,never,'folder',async(_,args)=>{
    assert.equal(args.copySpans,undefined)
    return null
  },async()=>({}))
})

test('folder move retargets nested and outside references but leaves content moving together intact',()=>{
  const from='C:\\书\\杂记', to='C:\\书\\归档\\摘 #1'
  const text=picture+'\n\n![封面](../封面.png#frag)'
  const changes=imageChanges(text,from+'\\a.md',to+'\\a.md',from,to,true)
  assert.equal(changes.length,1)
  assert.equal(changes[0].insert,'../../封面.png')
  const outside='C:\\书\\目录.md'
  const other=imageChanges('![封面](杂记/图/A.png)\n![旧](杂记甲/图/A.png)',outside,outside,from,to,true)
  assert.equal(other.length,1)
  assert.equal(other[0].insert,'./归档/摘%20%231/图/A.png')
  assert.deepEqual(imageChanges(picture,'/s/a.md','/s/b.md','/s/a.md','/s/b.md',false),[])
})

test('scan from the workspace root updates unopened notes inside and outside after approval',async()=>{
  const raw='\ufeff🍀\r\n\r\n![封面](../封面.png#p)\n\n![内图](图/a.png)\r\n'
  const other='![引用](../草稿/图/logo.png)\n![同名前缀](../草稿甲/图/logo.png)'
  const tree={'':['归档','文集'],'归档':['草稿'],'归档/草稿':['a.md'],'文集':['b.md','c.md']}
  const files={'归档/草稿/a.md':raw,'文集/b.md':other,'文集/c.md':'![图](其他/a.png)'}
  const params={docs:[],from:'/书/草稿',to:'/书/归档/草稿',directory:true,
    scope:{id:5,to:'归档/草稿'},modal:async(_,body)=>{
      assert.match(body,/归档\/草稿\/a.md/)
      assert.match(body,/文集\/b.md/)
      assert.doesNotMatch(body,/文集\/c.md/)
      return {}
    },apply:never,toast:()=>{}}
  const writes=[], grants=[]
  const send=async(command,args)=>{
    if (command==='workspace_entries') return tree[args.relative].map(name=>({name,directory:!name.endsWith('.md')}))
    if (command==='workspace_text') return files[args.relative]
    if (command==='workspace_open') {grants.push(args.relative);return '/书/'+args.relative}
    if (command==='peek_doc') return {text:files[args.path.slice(3)],version:'v1'}
    if (command==='save_rebased') {writes.push(args);return {...args,version:'v2'}}
    never()
  }
  await repairMovedImages({...params,modal:async()=>null},send)
  assert.equal(writes.length,0)
  assert.equal(grants.length,0)
  await repairMovedImages(params,send)
  assert.deepEqual(writes,[
    {path:'/书/文集/b.md',version:'v1',text:other.replace('../草稿/','../归档/草稿/')},
    {path:'/书/归档/草稿/a.md',version:'v1',text:raw.replace('../封面','../../封面')}
  ])
})

test('directory scans stop on cancellation or a disclosed limit without silent writes',async()=>{
  const notices=[], reads=[]
  const params={docs:[],from:'/书/图',to:'/书/图片',directory:true,scope:{id:2,to:'图片'},
    modal:never,apply:never,toast:value=>notices.push(value)}
  const send=async(command,args)=>{
    if (command==='workspace_entries') return [{name:'a.md'},{name:'b.md'},{name:'c.md'}]
    if (command==='workspace_text') {reads.push(args.relative);return picture}
    never()
  }
  const controller=new AbortController()
  await repairMovedImages({...params,signal:controller.signal},(command,args)=>{
    if (command==='workspace_text') controller.abort()
    return send(command,args)
  })
  assert.deepEqual(reads,['a.md'])
  assert.match(notices[0],/已停止检查/)
  let prompt
  await repairMovedImages({...params,entryLimit:2,modal:async(_,body)=>{prompt=body;return null}},send)
  assert.match(prompt,/已达到 2 个条目/)
  assert.deepEqual(reads,['a.md','a.md','b.md'])
})

test('a folder scan updates an unsaved outside buffer only within the selected tree',async()=>{
  const inside={path:'C:\\资料\\日记.md',loaded:true,version:'v1',raw:'原稿',text:'原稿\n'+picture}
  const outside={...inside,path:'C:\\资料库\\日记.md'}
  const options={docs:[inside,outside],from:'C:\\资料\\图',to:'C:\\资料\\图片',directory:true,scope:{id:1,to:'图片'},
    apply(doc,changes,text){assert.equal(doc,inside);doc.text=text},modal:async()=>({}),toast:()=>{}}
  await repairMovedImages(options,async(command)=>{
    if (command==='workspace_entries') return [{name:'日记.md'}]
    if (command==='workspace_open') return inside.path
    if (command==='peek_doc') return {text:'原稿',version:'v1'}
    never()
  })
  assert.equal(inside.text,'原稿\n'+picture.replace('图/','./图片/'))
  assert.equal(inside.disk,'原稿')
  assert.equal(outside.text,'原稿\n'+picture)
})

test('a concurrent external change prevents both disk and buffer rewrites',async()=>{
  const doc={path:'/书/归档/a.md',text:picture+'\n草稿',raw:picture,disk:picture,loaded:true,version:'v1'}
  const notices=[]
  await repairMovedImages({docs:[doc],from:'/书/a.md',to:doc.path,directory:false,scope:{id:4,to:'归档/a.md'},
    modal:async()=>({}),toast:t=>notices.push(t),apply:never},async(command)=>{
    if (command==='workspace_open') return doc.path
    if (command==='peek_doc') return {text:'外部更新',version:'v2'}
    never()
  })
  assert.match(notices[0],/未能检查或更新/)
  assert.equal(doc.text,picture+'\n草稿')
  assert.equal(doc.version,'v1')
})
