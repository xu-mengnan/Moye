import test from 'node:test'
import assert from 'node:assert/strict'
import { localImages } from '../src/local-images.js'
import { markdownTools } from '../src/markdown.js'

function image(path, type = 'image/png') {
  const file = new File(['abc'], path.split('/').at(-1), { type })
  return Object.defineProperty(file, 'webkitRelativePath', { value: path })
}

test('images resolve with or without the selected folder, including URL escapes and Windows separators', t => {
  const create = t.mock.method(URL, 'createObjectURL', () => 'blob:image')
  const revoke = t.mock.method(URL, 'revokeObjectURL', () => {})
  const files = localImages([image('资料/fig/山 湖.png'), image('资料/图.jpg', 'image/jpeg')])
  assert.equal(files.count, 2)
  assert.equal(create.mock.callCount(), 0)
  for (const path of ['资料/fig/山 湖.png', '.\\fig\\山 湖.png', './fig/' + encodeURIComponent('山 湖.png') + '?v=1#img']) {
    assert.equal(files.resolve(path), 'blob:image')
  }
  assert.equal(create.mock.callCount(), 1)
  files.dispose()
  files.dispose()
  assert.equal(revoke.mock.callCount(), 1)
  assert.equal(files.resolve('fig/山 湖.png'), '')
  assert.equal(files.count, 0)
})

test('blocked paths and non-raster files never get blob URLs', t => {
  const create = t.mock.method(URL, 'createObjectURL', () => 'blob:image')
  const files = localImages([
    image('fig/1.png'), image('fig/2.svg', 'image/svg+xml'), image('fig/3.png', 'text/html')
  ])
  assert.equal(files.count, 1)
  for (const path of [
    '2.svg', '3.png', '4.png', '%', '/1.png', '\\\\fig\\1.png', 'C:\\fig\\1.png',
    '../1.png', 'fig/../1.png', 'fig/%2e%2e%5C1.png', '%2Ffig%2F1.png',
    'file:///fig/1.png', 'https://fig/1.png', 'data:image/png;base64,YWJj'
  ]) assert.equal(files.resolve(path), '', path)
  assert.equal(create.mock.callCount(), 0)
})

test('each cloned draft can detach and reattach images independently',()=>{
  const a=localImages([image('图/a.png')]),b=a.clone()
  const first=a.resolve('a.png'),second=b.resolve('a.png')
  assert.ok(first && second && first!==second)
  a.dispose()
  assert.equal(b.resolve('a.png'),second)
  b.dispose()
})

test('HTML export reads referenced files only once and preserves unrelated content', async t => {
  const previous = globalThis.FileReader
  t.after(() => {
    if (previous) globalThis.FileReader = previous
    else delete globalThis.FileReader
  })
  const loaded = []
  globalThis.FileReader = class {
    readAsDataURL(file) {
      loaded.push(file.name)
      this.result = 'data:' + file.type + ';base64,YWJj'
      queueMicrotask(() => this.onload())
    }
  }
  const files = localImages([image('fig/山 湖.png'), image('fig/unused.jpg', 'image/jpeg')])
  t.after(files.dispose)
  const { render } = markdownTools(files.resolve)
  files.resolve('unused.jpg')
  const html = render('![山](fig/山%20湖.png)\n\n![湖](./山%20湖.png)')
  const other = '<img src="blob:another"><p>普通文本</p>'
  const result = await files.embed(html + other)
  assert.deepEqual(loaded, ['山 湖.png'])
  assert.equal(result.match(/src="data:image\/png;base64,YWJj"/g)?.length, 2)
  assert.ok(result.endsWith(other))
  assert.match(html, /src="blob:/)
})
