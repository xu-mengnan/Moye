import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {selectMenu} from './menubar-browser.mjs'

export default async function recoverySmoke(page) {
  const dialog=page.locator('#dialog')
  const primary=dialog.locator('footer .primary')
  const editor=page.locator('.cm-content')
  const act=id=>page.locator('[data-action="'+id+'"]:visible').first().click()
  const press=key=>page.keyboard.press(key)
  const type=text=>page.keyboard.insertText(text)
  const fileMenu=id=>selectMenu(page,'file',id)
  const state=text=>page.locator('.save-state').filter({hasText:text}).waitFor()
  const fit=async()=>assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1 &&
    [...el.querySelectorAll('.modes button')].every(button=>parseFloat(getComputedStyle(button).fontSize)>10)))
  // Simulate a File System Access handle without granting access to user files.
  await page.evaluate(()=>{
    const fixture=window.disk={text:'从北门出发\n中间\n周六返程',writes:0,permission:'granted',pickers:0}
    const handle={
      name:'路线.md',
      getFile:async()=>new File([fixture.text],handle.name,{lastModified:42}),
      queryPermission:async()=>fixture.permission,
      createWritable:async()=>{
        let pending
        return {
          write:async text=>{pending=text},
          close:async()=>{fixture.writes++;fixture.text=pending},
          abort:async()=>{}
        }
      }
    }
    window.showOpenFilePicker=async()=>[handle]
    window.showSaveFilePicker=async()=>{fixture.pickers++;throw new DOMException('取消','AbortError')}
  })
  await act('open')
  await page.locator('#filename').filter({hasText:'路线.md'}).waitFor()
  await act('source')
  await act('settings')
  const toggle=dialog.locator('[name=autosave]')
  assert.equal(await toggle.isChecked(),false)
  await toggle.check()
  await primary.click()
  await editor.focus()
  await press('Control+a')
  await type('从南门出发\n中间\n周日返程')
  await state('等待自动保存')
  await fileMenu('saveAs')
  await page.waitForFunction(()=>window.disk.pickers===1)
  await state('等待自动保存')
  await state('已保存到文件')
  const disk=()=>page.evaluate(()=>window.disk)
  assert.equal((await disk()).text,'从南门出发\n中间\n周日返程')
  await fileMenu('history')
  await dialog.locator('#preview').filter({hasText:'从北门'}).waitFor()
  await dialog.locator('#diff-version').click()
  assert.equal(await dialog.locator('#comparison section').count(),2)
  assert.deepEqual(await dialog.locator('#comparison mark').allTextContents(),['南','北','日','六'])
  assert.ok(await primary.isDisabled())
  await dialog.locator('#comparison input').first().check()
  await page.setViewportSize({width:375,height:650})
  await fit()
  await primary.click()
  await state('自动保存暂停')
  assert.equal(await editor.innerText(),'从北门出发\n中间\n周日返程')
  await press('Control+z')
  assert.equal(await editor.innerText(),'从南门出发\n中间\n周日返程')
  await press('Control+y')
  await page.waitForTimeout(3300)
  assert.equal((await disk()).writes,1)
  await press('Control+s')
  await state('已保存到文件')
  assert.equal((await disk()).text,'从北门出发\n中间\n周日返程')
  await page.evaluate(()=>window.disk.permission='prompt')
  await editor.focus()
  await press('Control+End')
  await type('，带伞')
  await state('自动保存暂停')
  assert.deepEqual(await disk(),{writes:2,pickers:1,permission:'prompt',text:'从北门出发\n中间\n周日返程'})
  console.log('PASS authorized browser autosave, selective history, undo, manual resume and permission loss')

  await fileMenu('new')
  await type('草稿正文 <b>示例</b> 🌱')
  await fileMenu('backup')
  await fit()
  const rows=dialog.locator('#backup-list label')
  assert.equal(await rows.count(),2)
  const all=dialog.locator('#backup-selection input')
  await all.uncheck()
  assert.ok(await primary.isDisabled())
  await all.check()
  const saving=page.waitForEvent('download')
  await primary.click()
  const download=await saving
  assert.ok(download.suggestedFilename().endsWith('.moye.json'))
  const buffer=await readFile(await download.path())
  const data=JSON.parse(buffer)
  assert.deepEqual(data.documents.map(row=>row.text),['草稿正文 <b>示例</b> 🌱','从北门出发\n中间\n周日返程，带伞'])
  assert.ok(!data.documents.some(row=>row.path || row.id || row.handle || row.disk))
  await fileMenu('backup')
  await dialog.locator('#backup-import').click()
  const upload=buffer=>dialog.locator('input[type=file]').setInputFiles({name:'导入.moye.json',mimeType:'application/json',buffer})
  await upload(Buffer.from('{"format":"moye-drafts"}'))
  await dialog.locator('#backup-message').filter({hasText:'无法识别'}).waitFor()
  assert.ok(await primary.isDisabled())
  await upload(buffer)
  await rows.last().waitFor()
  await fit()
  assert.equal(await rows.locator('b').count(),0)
  await rows.first().locator('input').uncheck()
  await dialog.locator('#backup-export').click()
  await dialog.locator('#backup-import').click()
  assert.ok(!await rows.first().locator('input').isChecked())
  await primary.click()
  await page.locator('#filename').filter({hasText:'路线（恢复）.md'}).waitFor()
  await state('仅本地草稿')
  assert.equal(await editor.innerText(),data.documents[1].text)
  assert.equal((await disk()).writes,2)
  await page.setViewportSize({width:1280,height:820})
  await page.reload()
  await page.locator('#filename').filter({hasText:'路线（恢复）.md'}).waitFor()
  assert.equal(await editor.innerText(),data.documents[1].text)
  assert.equal(await page.locator('#doclist .row').filter({hasText:'路线'}).count(),2)
  assert.equal(await page.locator('#doclist .row').filter({hasText:'未命名'}).count(),1)
  console.log('PASS backup download, invalid input, selective restore, name collisions, narrow dialogs and reload')

  // Use an actual saved snapshot, with a surrogate pair split exactly at the
  // preview boundary and changes on both sides of the 50-hunk page boundary.
  await page.evaluate(()=>{window.showSaveFilePicker=undefined})
  await fileMenu('new')
  const prefix='山'.repeat(11999)+'🌳\n'
  const lines=Array.from({length:53},(_,i)=>'段落 '+i+'\n原稿 '+i)
  await type(prefix+lines.join('\n'))
  const copy=page.waitForEvent('download')
  await act('save')
  await copy
  await editor.focus()
  await press('Control+a')
  await type(prefix+lines.join('\n').replaceAll('原稿','新稿'))
  await fileMenu('history')
  await dialog.locator('#preview').getByRole('button',{name:'下页'}).click()
  await dialog.locator('#preview').filter({hasText:'🌳'}).waitFor()
  await dialog.locator('#diff-version').click()
  const changes=dialog.locator('#comparison input')
  assert.equal(await changes.count(),50)
  await changes.first().check()
  await dialog.getByRole('button',{name:'下一页'}).click()
  assert.equal(await changes.count(),3)
  await changes.last().check()
  await dialog.getByRole('button',{name:'上一页'}).click()
  assert.ok(await changes.first().isChecked())
  await primary.click()
  const mixed=page.waitForEvent('download')
  await act('save')
  const actual=await readFile(await (await mixed).path(),'utf8')
  const expected=prefix+lines.map((line,i)=>i===0 || i===52?line:line.replace('原稿','新稿')).join('\n')
  assert.equal(actual,expected)
  console.log('PASS full long preview and exact partial restore across multiple pages of changes')
}
