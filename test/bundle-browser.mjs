import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {unzipSync,strFromU8} from 'fflate'
import {selectMenu} from './menubar-browser.mjs'

export default async function bundleSmoke(page) {
  const dialog=page.locator('#dialog')
  const open=async()=>{
    await selectMenu(page,'file','bundle')
    await dialog.locator('footer .primary:enabled').waitFor()
  }
  const download=async()=>{
    const event=page.waitForEvent('download')
    await dialog.locator('footer .primary').click()
    const file=await event
    assert.match(file.suggestedFilename(),/\.zip$/)
    return unzipSync(new Uint8Array(await readFile(await file.path())))
  }
  await open()
  const sample=await download()
  assert.match(strFromU8(sample['山野漫游手记.md']),/\.\/山野漫游手记.assets\/封面\.jpg/)
  assert.ok(sample['山野漫游手记.assets/封面.jpg'].length>1000)
  await page.evaluate(()=>{
    const storage=window.fixture={}
    const source='![图](图片/甲%20乙.png)\r\n\r\n![失效](找不到.png)\r\n\r\n![外部](https://example.org/a.jpg)'
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=4
    const bytes=Uint8Array.from(atob(canvas.toDataURL().split(',')[1]),c=>c.charCodeAt(0))
    const file=(name,body)=>({name,kind:'file',async getFile(){return new File([body],name)}})
    const folder=(name,items)=>({name,kind:'directory',async *values(){yield*items},
      async getDirectoryHandle(name){return items.find(i=>i.name===name)},
      async getFileHandle(name){return items.find(i=>i.name===name)}})
    const root=folder('测试',[file('资料.md',source),folder('图片',[file('甲 乙.png',bytes),file('额外.png',bytes)])])
    storage.bytes=Array.from(bytes)
    window.showDirectoryPicker=async()=>root
  })
  await selectMenu(page,'file','openFolder')
  await page.locator('[data-file="资料.md"]').click()
  await page.locator('.modes [data-action=source]').click()
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('未保存的修改')
  await open()
  assert.match(await dialog.innerText(),/缺少 1 张/)
  assert.match(await dialog.innerText(),/找不到\.png/)
  assert.doesNotMatch(await dialog.innerText(),/额外/)
  await dialog.locator('#cancel').click()
  await open()
  const zip=await download()
  assert.deepEqual(Object.keys(zip),['资料.md','资料.assets/甲 乙.png'])
  const text=strFromU8(zip['资料.md'])
  assert.match(text,/\.\/资料\.assets\/甲%20乙\.png\)\r\n\r\n/)
  assert.match(text,/找不到.png/)
  assert.match(text,/https:\/\/example.org\/a.jpg\)未保存的修改$/)
  assert.deepEqual(Array.from(zip['资料.assets/甲 乙.png']),await page.evaluate(()=>window.fixture.bytes))
  assert.match(await page.locator('.cm-content').innerText(),/图片\/甲%20乙\.png/)
  await page.locator('.save-state').filter({hasText:'未写入文件'}).waitFor()
  console.log('PASS offline ZIP, sample cover, workspace images, missing list, no network and unsaved source')
}
