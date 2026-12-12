import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import {
  documentImages, parseNative, pathKey, pendingEdits,
  recentDocuments, relativeImage, writeNative
} from '../src/native.js'

const original = 'D:\\项目 笔记\\一\\记录.md'
const copy = 'E:\\归档\\记录.md'
const opened = (text = '原文') => parseNative({path:original, name:'记录.md', version:'v1', text})
const identity = async text => text
const noConflict = () => assert.fail('普通保存不应触发冲突提示')

test('native identity uses complete paths, folding Windows case and separators only', () => {
  assert.equal(pathKey(original), pathKey('d:/项目 笔记/一/记录.MD'))
  assert.equal(pathKey('\\\\HOST\\Share\\NOTE.md'), pathKey('\\\\host\\share\\note.md'))
  assert.notEqual(pathKey(original), pathKey(copy))
  assert.notEqual(pathKey('/Users/me/Note.md'), pathKey('/Users/me/note.md'))
  assert.equal(pathKey(null), '')
})

test('startup recents keep recovered edits, distinguish equal names and leave clean files unloaded', () => {
  const recovery = {id:'1', path:original, name:'记录.md', text:'未存修改', dirty:true, version:'v1'}
  const untitled = {id:'2', name:'记录.md', text:'普通草稿'}
  const docs = [untitled, recovery]
  recentDocuments(docs, [copy, 'd:/项目 笔记/一/记录.md', original])
  assert.equal(docs.length, 3)
  assert.equal(docs[0].path, copy)
  assert.equal(docs[0].name, '记录.md')
  assert.ok(!docs[0].loaded)
  assert.equal(pendingEdits(docs[0]), false)
  assert.equal(docs[1], recovery)
  assert.equal(docs[1].text, '未存修改')
  assert.equal(pendingEdits(recovery), true)
  assert.equal(docs[2], untitled)
  assert.equal(pendingEdits(untitled), false)
})

test('startup does not duplicate an uncached recent path with equivalent spellings', () => {
  const docs = []
  recentDocuments(docs, ['', original, 'd:/项目 笔记/一/记录.MD', original])
  assert.equal(docs.length, 1)
  assert.equal(docs[0].path, original)
})

test('saving unchanged text preserves mixed line endings, BOM and literal sample-like URLs', async () => {
  const raw = '\ufeff# 标题\r\n\n![图](moye://mountains)\r末段'
  const doc = opened(raw)
  assert.equal(doc.text, '# 标题\n\n![图](moye://mountains)\n末段')
  const result = await writeNative(doc, false, () => assert.fail('用户文件不应自动展开示例图片'),
    noConflict, async (_, args) => {
      assert.equal(args.text, raw)
      return {path:original, name:doc.name, text:args.text, version:'v1'}
    })
  assert.equal(result.raw, raw)
  assert.equal(result.disk, doc.text)
})

test('in-place save sends the original version, BOM and CRLF and adopts the new version', async () => {
  const doc = opened('\uFEFF# 标题\r\n\r\n内容\r\n')
  assert.equal(doc.text, '# 标题\n\n内容\n')
  assert.equal(pendingEdits(doc), false)
  doc.text += '下一行 🌲\n'
  assert.equal(pendingEdits(doc), true)
  const response = await writeNative(doc, false, identity, noConflict, async (command, args) => {
    assert.equal(command, 'save_doc')
    assert.equal(args.path, original)
    assert.equal(args.version, 'v1')
    assert.equal(args.asNew, false)
    assert.equal(args.text, '\uFEFF# 标题\r\n\r\n内容\r\n下一行 🌲\r\n')
    return {path:original, name:doc.name, version:'v2', text:args.text}
  })
  Object.assign(doc, response)
  assert.equal(doc.version, 'v2')
  assert.equal(doc.disk, doc.text)
  assert.equal(doc.dirty, false)
  assert.equal(pendingEdits(doc), false)
})

test('cancelling Save As and first save never relinks a document or changes its text', async () => {
  for (const [doc, as] of [[opened(), true], [{name:'未命名', text:'草稿'}, false]]) {
    doc.text += ' 修改'
    const before = {...doc}
    const result = await writeNative(doc, as, identity, noConflict, async (command, args) => {
      assert.equal(command, 'save_doc')
      assert.equal(args.asNew, true)
      assert.ok(args.name.endsWith('.md'))
      return null
    })
    assert.equal(result, null)
    assert.deepEqual(doc, before)
  }
})

test('a conflict permits cancellation or a separate save, never a forced overwrite', async () => {
  for (const agree of [false, true]) {
    const doc = opened()
    doc.text = '编辑过的内容'
    const attempts = []
    const result = await writeNative(doc, false, identity, async () => agree, async (command, args) => {
      assert.equal(command, 'save_doc')
      attempts.push(args.asNew)
      if (!args.asNew) throw new Error('CONFLICT')
      return {path:copy, name:doc.name, version:'v3', text:args.text}
    })
    assert.deepEqual(attempts, agree ? [false, true] : [false])
    assert.equal(doc.path, original)
    assert.equal(doc.version, 'v1')
    assert.equal(pendingEdits(doc), true)
    if (agree) {
      assert.equal(result.path, copy)
      assert.equal(result.version, 'v3')
      assert.equal(result.disk, doc.text)
    } else assert.equal(result, null)
  }
})

test('write errors other than a version conflict propagate without a retry', async () => {
  const doc = opened()
  doc.text = '新内容'
  let attempts = 0
  await assert.rejects(writeNative(doc, false, identity, noConflict, async () => {
    attempts++
    throw new Error('只读')
  }), /只读/)
  assert.equal(attempts, 1)
  assert.equal(pendingEdits(doc), true)
})

test('typing during an in-flight write preserves newer edits with the new disk revision', async () => {
  const doc = opened()
  doc.text = '已提交'
  const result = await writeNative(doc, false, identity, noConflict, async (_, args) => {
    doc.text = '保存途中继续输入'
    return {path:original, name:doc.name, version:'v2', text:args.text}
  })
  Object.assign(doc, result)
  assert.equal(doc.version, 'v2')
  assert.equal(doc.disk, '已提交')
  assert.equal(doc.text, '保存途中继续输入')
  assert.equal(doc.dirty, true)
  assert.equal(pendingEdits(doc), true)
  doc.text = doc.disk
  assert.equal(pendingEdits(doc), false)
})

test('relative image references are decoded once and cannot request absolute paths', () => {
  assert.equal(relativeImage('..\\图\\示例%201%23a.png?v=1#part'), '../图/示例 1#a.png')
  assert.equal(relativeImage('fig/%2520.png'), 'fig/%20.png')
  assert.equal(relativeImage('fig/%E5%B1%B1.png'), 'fig/山.png')
  for (const bad of ['#part','%','dir/%00.png','/a.png','%2fetc/a.png','C:\\a.png',
    '\\\\host\\share\\a.png','%5C%5Chost/share/a.png','https://example.org/a.png','data:image/png;base64,YQ==']) {
    assert.equal(relativeImage(bad), '', bad)
  }
})

test('image requests coalesce per document and a disposed cache cannot repaint a different file', async () => {
  const calls = [], updates = []
  function images(path, data) {
    return documentImages(path, () => updates.push(path), async (command, args) => {
      calls.push([command, args.path, args.relative])
      return data
    })
  }
  const a = images(original, 'data:image/png;base64,YQ==')
  const b = images(copy, 'data:image/png;base64,Yg==')
  const closed = images('/tmp/old.md', 'data:image/png;base64,Yw==')
  for (const cache of [a,b,closed]) {
    assert.equal(cache.resolve('fig/图%201.png'), '')
    assert.equal(cache.resolve('fig\\图 1.png#fragment'), '')
    assert.equal(cache.resolve('file:///forbidden.png'), '')
  }
  closed.dispose()
  await Promise.all([a.ready(),b.ready(),closed.ready()])
  assert.equal(a.resolve('fig/图 1.png'), 'data:image/png;base64,YQ==')
  assert.equal(b.resolve('fig/图 1.png'), 'data:image/png;base64,Yg==')
  assert.equal(closed.resolve('fig/图 1.png'), '')
  assert.deepEqual(calls, [original,copy,'/tmp/old.md'].map(path => ['image',path,'fig/图 1.png']))
  await delay(75)
  assert.deepEqual(updates, [original,copy])
  a.dispose()
  b.dispose()
})
