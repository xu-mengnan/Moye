import assert from 'node:assert/strict'
import {selectMenu} from './menubar-browser.mjs'

export default async function referencesSmoke(page) {
  await page.addInitScript(()=>{
    const root='D:\\资料',path=relative=>root+'\\'+relative.replaceAll('/','\\')
    const files={'首页.md':'# 首页\r\n\r\n[接口](接口.md#API)\r\n[失效](丢失.md)',
      '接口.md':'# API\n\n[返回](首页.md#首页)','示例.md':'[接口][a]\n\n[a]: 接口.md#API'}
    const versions=new Map()
    const state=window.linksQA={files,moves:0,writes:[]}
    const doc=relative=>({path:path(relative),name:relative.split('/').at(-1),text:files[relative],version:versions.get(relative)||'v1'})
    window.__TAURI__={core:{invoke:async(cmd,a={})=>{
      const relative=a.path?.slice(root.length+1).replaceAll('\\','/')
      switch(cmd) {
        case 'restore_workspace':return [1,'资料',root]
        case 'workspace_entries':return Object.keys(files).map(name=>({name,directory:false}))
        case 'workspace_open':return path(a.relative)
        case 'read_doc':return doc(relative)
        case 'peek_doc':return a.version===doc(relative).version?null:doc(relative)
        case 'workspace_text':
          if (state.hold) await new Promise(resolve=>{window.resumeRead=resolve})
          return files[a.relative]
        case 'workspace_move':
          state.moves++
          files[a.to]=files[a.from]
          delete files[a.from]
          return [path(a.from),path(a.to)]
        case 'save_rebased':
          if (a.version!==doc(relative).version) throw Error('CONFLICT')
          files[relative]=a.text
          state.writes.push(relative)
          versions.set(relative,'v2')
          return doc(relative)
        default:return []
      }
    }}}
  })
  await page.reload()
  const dialog=page.locator('#dialog'),editor=page.locator('.cm-content')
  const press=key=>page.keyboard.press(key)
  const state=()=>page.evaluate(()=>window.linksQA)
  const run=async(from='接口.md',to='新 API #1.md',pending=false)=>{
    await page.locator('[data-entry="'+from+'"] .tree-actions').click()
    await page.locator('#menu').getByRole('menuitem',{name:'重命名'}).click()
    await dialog.locator('input[name=name]').fill(to)
    await dialog.locator('footer .primary').click()
    await dialog.locator(pending?'#move-progress':'#move-review').waitFor()
  }
  await page.locator('[data-file="首页.md"]').click()
  await page.locator('#filename').filter({hasText:'首页.md'}).waitFor()
  await page.locator('.modes [data-action=source]').click()
  await editor.focus()
  await press('Control+End')
  await page.keyboard.insertText('\n[未保存](接口.md#不存在)')
  await run()
  assert.equal((await state()).moves,0)
  assert.match(await dialog.innerText(),/新%20API%20%231.md/)
  assert.match(await dialog.innerText(),/草稿/)
  await dialog.locator('#cancel').click()
  assert.ok((await state()).files['接口.md'])
  await run()
  await dialog.locator('.reference-rows label').filter({hasText:'示例.md'}).locator('input').uncheck()
  await dialog.locator('footer .primary').click()
  await page.locator('[data-file="新 API #1.md"]').waitFor()
  assert.deepEqual((await state()).writes,['首页.md'])
  assert.equal((await state()).files['首页.md'],'# 首页\r\n\r\n[接口](./新%20API%20%231.md#API)\r\n[失效](丢失.md)')
  assert.ok((await state()).files['示例.md'].includes('接口.md#API'))
  assert.match(await editor.innerText(),/未保存.*%231\.md#不存在/)
  await selectMenu(page,'tools','checkLinks')
  const result=dialog.locator('.issue-rows button')
  await result.nth(2).waitFor()
  assert.equal(await result.count(),3)
  await dialog.locator('#link-check select').selectOption('heading')
  assert.equal(await result.count(),1)
  assert.match(await result.innerText(),/不存在/)
  await result.click()
  await page.locator('#position').filter({hasText:'已选'}).waitFor()
  assert.equal(await page.evaluate(()=>getSelection().toString()),'./新%20API%20%231.md#不存在')
  assert.deepEqual((await state()).writes,['首页.md'])
  await page.evaluate(()=>{window.linksQA.hold=true})
  await run('新 API #1.md','终稿.md',true)
  await dialog.getByRole('button',{name:'停止检查'}).click()
  await page.evaluate(()=>{window.linksQA.hold=false;window.resumeRead()})
  await page.locator('#toast').filter({hasText:'已停止检查'}).waitFor()
  const before=await state()
  assert.equal(before.moves,1)
  assert.ok(before.files['新 API #1.md'])
  await run('新 API #1.md','终稿.md')
  await dialog.locator('.select-files input').uncheck()
  assert.ok(await dialog.locator('footer .primary').isDisabled())
  await dialog.locator('.skip-update').click()
  await page.locator('[data-file="终稿.md"]').waitFor()
  const after=await state()
  assert.equal(after.moves,2)
  assert.deepEqual(after.writes,before.writes)
  assert.equal(after.files['首页.md'],before.files['首页.md'])
  assert.equal(after.files['终稿.md'],before.files['新 API #1.md'])
  console.log('PASS preview before rename, cancellation, selective link updates, unsaved draft and broken link navigation')
}
