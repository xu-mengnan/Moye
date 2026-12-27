import assert from 'node:assert/strict'
import {selectMenu} from './menubar-browser.mjs'

export default async function assetSmoke(page) {
  await page.addInitScript(()=>{
    const root='D:\\写作', name='游记.md'
    const path=relative=>root+'\\'+relative.replaceAll('/','\\')
    let relative=name, pictures='图'
    const doc={name,path:path(name),text:'![湖](图/照片.png)\r\n\r\n原文',version:'v1'}
    window.__TAURI__={core:{invoke:async(command,args={})=>{
      switch (command) {
        case 'open_workspace':return [1,'写作',root]
        case 'workspace_entries':{
          const entries=args.relative ? [] : [{name:'归档',directory:true},{name:pictures,directory:true},{name:'引用.md',directory:false}]
          if ((args.relative ? args.relative+'/' : '')+name===relative) entries.push({name,directory:false})
          return entries
        }
        case 'workspace_open':return path(args.relative)
        case 'workspace_move':{
          if (args.directory) {
            pictures=args.to
            return [path(args.from),path(args.to)]
          }
          relative=args.to
          doc.path=path(relative)
          return [path(args.from),doc.path]
        }
        case 'workspace_text':
          if (args.relative==='引用.md' && window.slowScan) {
            await new Promise(resolve=>{window.finishImageRead=resolve})
            return '![图](图/照片.png)'
          }
          return args.relative==='引用.md'?'![图](图/照片.png)':doc.text
        case 'read_doc': case 'peek_doc':return args.version===doc.version ? null : {...doc}
        case 'image':{
          if (!window.pictures) throw Error('缺少图片')
          const canvas=document.createElement('canvas')
          canvas.width=canvas.height=8
          return canvas.toDataURL('image/png')
        }
        case 'export_html':window.shared=args.text;return true
        case 'save_rebased':
          window.fixed=args
          window.writes=(window.writes || 0)+1
          Object.assign(doc,{text:args.text,version:'v2'})
          return {...doc}
        case 'save_doc':window.saveAttempt=args;return null
        default: return []
      }
    }}}
  })
  await page.reload()
  const act=id=>page.locator('[data-action="'+id+'"]:visible').first().click()
  const btn=(name,parent=page)=>parent.getByRole('button',{name,exact:true})
  const dialog=page.locator('#dialog')
  await btn('打开文件夹').click()
  await page.locator('[data-file="游记.md"]').click()
  await page.locator('#filename').filter({hasText:'游记.md'}).waitFor()
  await act('read')
  await page.locator('article .missing').waitFor()
  await selectMenu(page,'file','html')
  await dialog.getByText('图/照片.png').waitFor()
  await btn('取消',dialog).click()
  assert.equal(await page.evaluate(()=>!!window.shared),false)
  await page.evaluate(()=>window.pictures=true)
  await selectMenu(page,'tools','retryImages')
  await page.waitForFunction(()=>document.querySelector('article img')?.naturalWidth===8)
  await selectMenu(page,'file','html')
  await page.waitForFunction(()=>window.shared?.includes('data:image/png;base64,'))
  await act('source')
  const editor=page.locator('.cm-content')
  await editor.focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('（未保存）')
  await page.locator('[data-entry="游记.md"] .tree-actions').click()
  await page.locator('#menu').getByRole('menuitem',{name:'移动到…'}).click()
  await btn('归档',dialog).click()
  await btn('移动到这里',dialog).click()
  await btn('移动并更新路径',dialog).click()
  await page.locator('[data-file="归档/游记.md"]').waitFor()
  const fixed=await page.evaluate(()=>window.fixed)
  assert.equal(fixed.version,'v1')
  assert.equal(fixed.text,'![湖](../图/照片.png)\r\n\r\n原文')
  assert.match(await editor.innerText(),/\.\.\/图\/照片\.png[\s\S]*未保存/)
  await selectMenu(page,'file','saveAs')
  assert.ok(await dialog.locator('input[name=copy]').isChecked())
  await btn('选择保存位置',dialog).click()
  await page.waitForFunction(()=>!!window.saveAttempt)
  const attempt=await page.evaluate(()=>window.saveAttempt)
  assert.equal(attempt.version,'v2')
  assert.equal(attempt.copySpans[0].relative,'../图/照片.png')
  assert.match(attempt.text,/未保存/)
  await page.evaluate(()=>{window.slowScan=true})
  await page.locator('[data-entry="图"] .tree-actions').click()
  await page.locator('#menu').getByRole('menuitem',{name:'重命名'}).click()
  await dialog.locator('input[name=name]').fill('图集')
  await btn('确认重命名',dialog).click()
  await btn('停止检查',dialog).click()
  await page.evaluate(()=>window.finishImageRead?.())
  await page.locator('#toast').filter({hasText:'已停止检查'}).waitFor()
  assert.equal(await page.locator('[data-entry="图集"]').count(),0)
  assert.equal(await page.evaluate(()=>window.writes),1)
  assert.match(await editor.innerText(),/\.\.\/图\/照片\.png[\s\S]*未保存/)
  await act('read')
  await page.locator('#doclist .row.active [data-action=docmenu]').click()
  await page.locator('#menu [data-action=clone]').click()
  await page.locator('#filename').filter({hasText:'副本'}).waitFor()
  await page.waitForFunction(()=>document.querySelector('article img')?.naturalWidth===8)
  await page.evaluate(()=>window.saveAttempt=null)
  await act('save')
  await btn('选择保存位置',dialog).click()
  await page.waitForFunction(()=>!!window.saveAttempt)
  const copy=await page.evaluate(()=>window.saveAttempt)
  assert.ok(copy.asNew && !copy.path && !copy.version)
  assert.equal(copy.imageBase,attempt.path)
  assert.equal(copy.copySpans[0].relative,'../图/照片.png')
  console.log('PASS missing image prompt, reload, move with unsaved edits, Save As copy plan and cancellation')
}
