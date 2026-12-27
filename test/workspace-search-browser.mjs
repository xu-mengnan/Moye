import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

// File URLs cannot use the browser's origin-private filesystem. Serve the
// same offline HTML from memory on an isolated origin, without network I/O.
async function restoredPermission(browser) {
  const page=await browser.newPage()
  page.setDefaultTimeout(6500)
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  try {
    const html=await readFile(process.env.MOYE_OFFLINE_PATH || new URL('../墨页.html',import.meta.url),'utf8')
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:html}))
    await page.addInitScript(()=>{
      const proto=FileSystemDirectoryHandle.prototype
      const check=proto.queryPermission
      proto.queryPermission=function(...args) {
        return localStorage.getItem('reauthorize') ? Promise.resolve('prompt') : check.apply(this,args)
      }
      proto.requestPermission=async()=>{
        localStorage.removeItem('reauthorize')
        return 'granted'
      }
      window.showDirectoryPicker=async()=>{
        const storage=await navigator.storage.getDirectory()
        return storage.getDirectoryHandle('工作区',{create:true})
      }
      window.writeFixture=async text=>{
        const folder=await (await window.showDirectoryPicker()).getDirectoryHandle('技术',{create:true})
        const file=await folder.getFileHandle('示例.md',{create:true})
        const writer=await file.createWritable()
        await writer.write(text)
        await writer.close()
      }
    })
    await page.goto('http://localhost/')
    await page.locator('.cm-content').waitFor()
    await page.evaluate(()=>window.writeFixture('原版本'))
    await page.locator('#workspace').getByRole('button',{name:'打开文件夹',exact:true}).click()
    await page.locator('[data-entry="技术"] .tree-item').click()
    await page.locator('[data-file="技术/示例.md"]').click()
    await page.locator('.cm-content').filter({hasText:'原版本'}).waitFor()
    await page.locator('.cm-content').focus()
    await page.keyboard.press('Control+End')
    await page.keyboard.insertText(' 本地修改')
    await page.waitForTimeout(650)
    await page.evaluate(()=>localStorage.setItem('reauthorize','1'))
    await page.reload()
    await page.locator('.cm-content').filter({hasText:'本地修改'}).waitFor()
    await page.getByRole('button',{name:'重新授权文件夹'}).click()
    await page.locator('[data-file="技术/示例.md"][aria-current=true]').waitFor()
    await page.locator('.save-state[data-brief="未保存"]').waitFor()
    await page.evaluate(()=>window.writeFixture('磁盘发生变化'))
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
    await page.locator('#disk-change').filter({hasText:'其他程序已修改'}).waitFor()
    assert.match(await page.locator('.cm-content').innerText(),/本地修改/)
    assert.deepEqual(errors,[])
  } finally {await page.close()}
}

// No system picker or private documents: both directory APIs use fixtures.
export default async function workspaceSearchSmoke(page) {
  const dialog=page.locator('#workspace-search')
  const input=dialog.locator('input[type=search]')
  const query=async value=>{
    await input.fill(value)
    await input.press('Enter')
    await dialog.locator('.summary').filter({hasText:'处匹配'}).waitFor()
  }
  await page.evaluate(()=>{
    const file=(name,text)=>({name,kind:'file',
      getFile:async()=>new File([text],name,{type:'text/markdown'}),
      async isSameEntry(other){return this===other}})
    const dir=(name,items)=>({name,kind:'directory',async *values(){yield*items}})
    window.showDirectoryPicker=async()=>dir('笔记',[
      file('写作.md','待改原文'),
      dir('中文目录',[file('深层.md','标题行\r\n第二行\r\n上下文 甲乙丙 结尾')]),
      dir('.hidden',[file('私密.md','甲乙丙')])
    ])
  })
  await page.locator('#workspace').getByRole('button',{name:'打开文件夹',exact:true}).click()
  await page.locator('[data-file="写作.md"]').click()
  await page.locator('.cm-content').filter({hasText:'待改原文'}).waitFor()
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('甲乙丙 · 尚未写回')
  await page.keyboard.press('Control+Alt+f')
  await query('待改原文')
  assert.equal(await dialog.locator('.search-hit').count(),0)
  await query('甲乙丙')
  const hits=dialog.locator('.search-hit')
  assert.equal(await hits.count(),2)
  assert.match(await hits.first().textContent(),/尚未写回/)
  assert.match(await hits.last().textContent(),/中文目录\/深层.md第 3 行 · 5 列上下文 甲乙丙 结尾/)
  await input.press('ArrowDown')
  await input.press('Enter')
  await page.locator('#filename').filter({hasText:'深层.md'}).waitFor()
  await page.locator('#position').filter({hasText:'已选 3'}).waitFor()
  await page.locator('#workspace .workspace-find').click()
  await dialog.locator('select').selectOption('folder')
  await dialog.locator('.summary').filter({hasText:'2 处匹配'}).waitFor()
  await hits.first().click()
  await page.locator('.cm-content').filter({hasText:'尚未写回'}).waitFor()
  await page.locator('#workspace').getByRole('button',{name:'关闭文件夹'}).click()

  await page.addInitScript(()=>{
    const path='D:\\恢复目录'
    window.__TAURI__={core:{invoke:async(command,args)=>{
      switch(command) {
        case 'restore_workspace':return localStorage.getItem('restore-disabled')?null:[3,'恢复目录',path]
        case 'workspace_entries':return args.relative ? [{name:'记录.md',directory:false}]:[{name:'展开它',directory:true}]
        case 'workspace_text':return '\ufeff原文\r\n只有磁盘上有'
        case 'workspace_open':return path+'\\展开它\\记录.md'
        case 'read_doc':return {path:args.path,name:'记录.md',text:'\ufeff原文\r\n只有磁盘上有',version:'v1'}
        case 'peek_doc':return null
        case 'close_workspace':localStorage.setItem('restore-disabled','1');return
        default:return []
      }
    }}}
  })
  await page.reload()
  await page.locator('[data-entry="展开它"] .tree-item').click()
  const entry=page.locator('[data-file="展开它/记录.md"]')
  await entry.waitFor()
  await page.reload()
  await entry.waitFor()
  await page.locator('#workspace .workspace-find').click()
  await query('只有磁盘上有')
  assert.match(await hits.first().textContent(),/记录.md第 2 行 · 1 列/)
  await hits.first().click()
  await page.locator('#filename').filter({hasText:'记录.md'}).waitFor()
  await page.locator('#position').filter({hasText:'已选 6'}).waitFor()
  await page.locator('#workspace').getByRole('button',{name:'关闭文件夹'}).click()
  await page.reload()
  await page.locator('#workspace').getByRole('button',{name:'打开文件夹',exact:true}).waitFor()
  assert.ok(!await entry.isVisible())
  await restoredPermission(page.context().browser())
}
