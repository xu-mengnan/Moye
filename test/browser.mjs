import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import tableSmoke from './table-browser.mjs'
import treeSmoke from './tree-browser.mjs'
import foldingSmoke from './folding-browser.mjs'
import outlineSmoke from './outline-browser.mjs'
import pdfSmoke from './pdf-browser.mjs'
import bundleSmoke from './bundle-browser.mjs'
import referencesSmoke from './link-maintenance-browser.mjs'
import quickSmoke from './quick-browser.mjs'
import markdownSmoke from './markdown-browser.mjs'
import workspaceSmoke from './workspace-smoke.js'
import smoke from './browser-smoke.js'
import codeSmoke from './code-blocks-browser.mjs'
import workspaceSearchSmoke from './workspace-search-browser.mjs'
import assetSmoke from './asset-browser.mjs'
import navigationSmoke from './navigation-browser.mjs'
import recoverySmoke from './recovery-browser.mjs'
import menubarSmoke, {selectMenu} from './menubar-browser.mjs'

const browser=await chromium.launch({channel:process.env.MOYE_BROWSER || undefined})
const url=process.env.MOYE_OFFLINE_PATH ? pathToFileURL(process.env.MOYE_OFFLINE_PATH).href : new URL('../墨页.html',import.meta.url).href
const errors=[]
const watch=async native=>{
  const page=await browser.newPage({viewport:{width:1380,height:900}})
  page.setDefaultTimeout(6500)
  page.on('pageerror',err=>errors.push(err.message))
  page.on('request',req=>{if(/^https?:/.test(req.url())) errors.push(req.url())})
  if (native) await page.addInitScript(()=>{
    window.calls=[]
    window.__TAURI__={core:{invoke:async (command,args)=>{
      window.calls.push(command)
      if(command==='save_doc') return {name:'笔记.md',path:'D:/笔记.md',text:args.text,version:'v1'}
      if(command==='export_backup') {
        window.backup=JSON.parse(args.text)
        return 'D:/备份/'+args.name
      }
      return []
    }}}
  })
  await page.goto(url)
  await page.locator('.cm-content').waitFor()
  return page
}
try {
  const page=await watch()
  const act=id=>page.locator('[data-action="'+id+'"]:visible').first().click()
  const sample=name=>page.locator('#doclist').getByRole('button',{name,exact:true}).click()
  const press=key=>page.keyboard.press(key)
  await smoke(page)
  console.log('PASS basic editing, undo, download and recovery')
  await act('new')
  await page.keyboard.insertText('第一版')
  const first=page.waitForEvent('download')
  await act('save')
  await first
  await page.locator('.cm-content').focus()
  await press('Control+End')
  await page.keyboard.insertText('，第二版')
  assert.match(await page.locator('.cm-content').innerText(),/第二版/)
  await selectMenu(page,'file','history')
  await page.locator('#preview').filter({hasText:'第一版'}).waitFor()
  await page.getByRole('button',{name:'恢复到编辑区'}).click()
  await page.waitForFunction(()=>document.querySelector('.cm-content').innerText.trim()==='第一版')
  await press('Control+z')
  assert.match(await page.locator('.cm-content').innerText(),/第二版/)
  await page.getByRole('button',{name:'关闭标签 未命名 2.md'}).click()
  await sample('未命名 2.md')
  assert.match(await page.locator('.cm-content').innerText(),/第二版/)
  console.log('PASS version preview, restore, undo and tab reopen')
  await sample('技术笔记.md')
  await act('live')
  await page.locator('#editor .katex').first().waitFor()
  await page.locator('#editor .diagram img').first().waitFor()
  await act('read')
  await page.locator('article .diagram img').waitFor()
  assert.ok(await page.locator('article .katex').count()>=2)
  assert.ok(await page.locator('article .hljs-keyword').count()>0)
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text}}}))
  await page.locator('article .copy-code').click()
  await page.waitForFunction(()=>window.copied?.includes('bisect_left'))
  await page.locator('article .copy-code').filter({hasText:'已复制'}).waitFor()
  const downloaded=page.waitForEvent('download')
  await selectMenu(page,'file','html')
  const html=await readFile(await (await downloaded).path(),'utf8')
  assert.match(html,/data:image\/svg\+xml/)
  assert.match(html,/data:font\/woff2/)
  assert.match(html,/class="hljs-keyword"/)
  assert.doesNotMatch(html,/<button\b|<script\b/)
  console.log('PASS code copy, math, diagram and offline HTML export')
  await menubarSmoke(await watch())
  await markdownSmoke(await watch())
  await codeSmoke(await watch())
  await workspaceSearchSmoke(await watch())
  console.log('PASS full-text search, hit selection and folder restoration')
  await assetSmoke(await watch())
  await navigationSmoke(await watch())
  await recoverySmoke(await watch())
  await tableSmoke(await watch())
  console.log('PASS visual table editing')
  await foldingSmoke(await watch())
  console.log('PASS heading folding')
  await outlineSmoke(await watch())
  await pdfSmoke(await watch())
  await bundleSmoke(await watch())
  await referencesSmoke(await watch())
  await quickSmoke(await watch())
  await treeSmoke(await watch())
  console.log('PASS file tree management')
  await workspaceSmoke(await watch())
  console.log('PASS folder tree, duplicate names and restored tabs')
  const desktop=await watch(true)
  const close=()=>desktop.evaluate(()=>window.dispatchEvent(new Event('moye-close')))
  await desktop.locator('.file-tools [data-action="new"]').click()
  await desktop.keyboard.insertText('仅本地草稿')
  await selectMenu(desktop,'file','backup')
  await desktop.locator('#dialog footer .primary').click()
  await desktop.locator('#toast').filter({hasText:/已备份 1 篇草稿到 D:\/备份\/墨页草稿-.*\.moye\.json/}).waitFor()
  assert.deepEqual(await desktop.evaluate(()=>window.backup.documents.map(d=>d.text)),['仅本地草稿'])
  await desktop.setViewportSize({width:640,height:540})
  await desktop.locator('.save-state[data-brief="草稿"]').waitFor()
  await close()
  await desktop.evaluate(()=>{window.cancelled=false;document.querySelector('dialog').addEventListener('close',()=>{window.cancelled=true},{once:true})})
  await desktop.getByRole('button',{name:'取消'}).click()
  await desktop.waitForFunction(()=>window.cancelled)
  assert.equal(await desktop.evaluate(()=>window.calls.includes('quit')),false)
  await close()
  await desktop.getByRole('button',{name:'仅保留本地草稿'}).click()
  await desktop.waitForFunction(()=>window.calls.includes('quit'))
  await desktop.reload()
  await desktop.locator('.cm-content').getByText('仅本地草稿').waitFor()
  await close()
  await desktop.getByRole('button',{name:'保存并退出'}).click()
  await desktop.waitForFunction(()=>window.calls.includes('quit'))
  assert.ok(await desktop.evaluate(()=>window.calls.includes('save_doc')))
  console.log('PASS simulated desktop exit, cancel, keep, reload and save')
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}
