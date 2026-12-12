import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { insertPhoto, saveWithAssets } from '../src/assets.js'

const png = 'data:image/png;base64,iVBORw0KGgo='
const other = 'data:image/gif;base64,R0lGODlh'
const photo = '![粘贴](' + png + ')'
const url = './文章.assets/image-123.png'
const path = '/notes/文章.md'
const untouched = () => assert.fail('Unexpected native dialog or command')
const identity = async text => text
const saved = (text,replacements) => ({path,name:'文章.md',version:'v2',text,replacements})

test('saved documents insert native relative paths, explicit embed bypasses IPC', async () => {
  const doc = {path}
  const result = await insertPhoto(doc,photo,'folder',untouched,async (command,args) => {
    assert.equal(command,'save_image')
    assert.deepEqual(args,{path,data:png})
    return url
  })
  assert.equal(result,photo.replace(png,url))
  assert.equal(await insertPhoto(doc,photo,'embed',untouched,untouched),photo)
  assert.equal(doc.photoRefs,undefined)
})

test('image write failure keeps original and gives a warning', async () => {
  const messages = []
  const doc = {path}
  assert.equal(await insertPhoto(doc,photo,'folder',x=>messages.push(x),async () => {
    throw Error('只读')
  }),photo)
  assert.match(messages[0],/只读.*嵌入/)
  assert.equal(doc.photoRefs.length,1)
})

test('first save translates UTF-16 editor positions to BOM+CRLF byte ranges, skipping examples', async () => {
  const doc = {name:'文章.md', text:'', bom:true, eol:'\r\n'}
  const md = await insertPhoto(doc,photo,'folder',untouched,untouched)
  assert.equal(md,photo)
  const prefix = '🍁 手册\n\n~~~\n'+md+'\n~~~\n\n![其他]('+other+')\n\n'
  doc.text = prefix + md + '\n\n' + await insertPhoto(doc,md,'folder',untouched,untouched)
  const expected = prefix + md.replace(png,url) + '\n\n' + md.replace(png,url)
  const raw = '\ufeff' + expected.replaceAll('\n','\r\n')
  const result = await saveWithAssets(doc,false,identity,untouched,'folder',async (command,args) => {
    assert.equal(command,'save_doc')
    assert.equal(args.asNew,true)
    const bytes = Buffer.from(args.text)
    assert.equal(args.assetSpans.length,2)
    for (const [from,to] of args.assetSpans) assert.equal(bytes.subarray(from,to).toString(),png)
    assert.equal(args.assetSpans[0][0],Buffer.byteLength('\ufeff'+prefix.replaceAll('\n','\r\n')+'![粘贴]('))
    return saved(raw,[url,url])
  })
  const state = EditorState.create({doc:doc.text})
  assert.equal(state.update({changes:result.changes}).state.doc.toString(),expected)
  assert.equal(result.disk,expected)
  assert.equal(result.raw,raw)
  assert.equal(result.dirty,false)
  assert.deepEqual(result.photoRefs,[])
})

test('Save As leaves unrelated user data alone, cancelled picks preserve draft references', async () => {
  const doc = {name:'文章.md',path,version:'v1',text:photo}
  await saveWithAssets(doc,true,identity,untouched,'folder',async (_,args) => {
    assert.equal(args.assetSpans,undefined)
    return saved(args.text,[])
  })
  await insertPhoto(doc,photo,'folder',()=>{},async()=>{throw Error('只读')})
  const before = structuredClone(doc)
  const result = await saveWithAssets(doc,true,identity,untouched,'folder',async (_,args) => {
    assert.equal(args.assetSpans.length,1)
    return null
  })
  assert.equal(result,null)
  assert.deepEqual(doc,before)
  const failed = await saveWithAssets(doc,true,identity,untouched,'folder',async (_,args) => saved(args.text,[null]))
  assert.match(failed.assetWarning,/正文/)
  assert.equal(failed.disk,photo)
  assert.equal(failed.changes,undefined)
})

test('typing while saving cannot be overwritten with migrated image changes', async () => {
  const doc = {name:'文章.md'}
  doc.text = await insertPhoto(doc,photo,'folder',untouched,untouched)
  const result = await saveWithAssets(doc,false,identity,untouched,'folder',async (_,args) => {
    doc.text = '继续输入\n\n' + doc.text
    return saved(args.text.replace(png,url),[url])
  })
  assert.equal(result.changes,undefined)
  assert.equal(result.dirty,true)
  assert.equal(result.disk,photo.replace(png,url))
  assert.equal(doc.text,'继续输入\n\n'+photo)
})
