import assert from 'node:assert/strict'

export default async function navigationSmoke(page) {
  const act=id=>page.locator('[data-action="'+id+'"]:visible').first().click()
  const editor=page.locator('.cm-content')
  const article=page.locator('#reader article')
  const title=text=>page.locator('#filename').filter({hasText:text}).waitFor()
  const dialog=page.locator('#dialog')
  const confirm=()=>dialog.locator('footer .primary').click()
  const press=key=>page.keyboard.press(key)
  await page.addInitScript(()=>{
    const root='D:\\笔记'
    const dir='笔记 集'
    const files={
      '入口.md':'# 起点\n\n[下篇](./笔记%20集/第二.md#重复-1)\n\n## 可折叠\n\n资料\n\n## 其他\n\n尾行',
      '笔记 集/第二.md':'# 第一节\n\n## 重复\n\n'+'正文\n\n'.repeat(42)+'## 重复\n\n回到此处\n\n'+'尾段\n\n'.repeat(35),
      '审阅.md':'原文\n中间\n结尾'
    }
    const path=relative=>root+'\\'+relative.replaceAll('/','\\')
    const state=window.fixture={files,v:1,saves:0}
    window.__TAURI__={core:{invoke:async(command,args={})=>{
      const relative=args.path?.slice(root.length+1).replaceAll('\\','/')
      const data=()=>({path:args.path,name:relative.split('/').at(-1),text:files[relative],
        version:relative==='审阅.md'?'v'+state.v:'v1'})
      switch(command) {
        case 'restore_workspace':return [1,'笔记',root]
        case 'workspace_entries':return args.relative ? [{name:'第二.md',directory:false}] :
          [{name:'入口.md',directory:false},{name:dir,directory:true},{name:'审阅.md',directory:false}]
        case 'workspace_open':return path(args.relative)
        case 'peek_doc':return args.version===data().version?null:data()
        case 'read_doc':return data()
        case 'save_doc':
          if (args.version!==data().version) throw Error('CONFLICT')
          state.saves++
          files[relative]=args.text
          state.v++
          return data()
        default:return []
      }
    }}}
  })
  await page.reload()
  await page.locator('[data-file="入口.md"]').click()
  await title('入口.md')
  await act('read')
  await article.locator('a[data-document]').click()
  await title('第二.md')
  await page.waitForFunction(()=>{
    const top=document.querySelector('#reader').getBoundingClientRect().top
    const h=document.querySelector('#section-重复-1')
    return h && Math.abs(h.getBoundingClientRect().top-top)<80
  })
  await press('Alt+ArrowLeft')
  await title('入口.md')
  await act('forward')
  await title('第二.md')
  await page.waitForFunction(()=>document.querySelector('#reader').scrollTop>400)
  await act('back')
  await act('live')
  await editor.locator('[data-live-local-link]').first().click({modifiers:['Control']})
  await title('第二.md')
  await page.locator('#position').filter({hasText:'行 89，列 1'}).waitFor()
  await act('back')
  await title('入口.md')
  await act('source')
  await editor.focus()
  await press('Control+End')
  await press('ArrowLeft')
  await editor.getByRole('button',{name:'折叠「可折叠」'}).click()
  await page.waitForTimeout(430)
  await page.reload()
  await title('入口.md')
  await editor.getByRole('button',{name:'展开「可折叠」'}).waitFor()
  assert.match(await page.locator('#position').innerText(),/行 11，列 2/)
  await act('link')
  await dialog.locator('input[name=url]').fill('./笔记 集/第二.md#重复-1')
  await dialog.locator('input[name=label]').fill('文章')
  await confirm()
  await editor.filter({hasText:'[文章]'}).waitFor()
  assert.match(await editor.innerText(),/\[文章\]\(\.\/笔记%20集\/第二.md#重复-1\)/)
  console.log('PASS relative links, repeated headings, navigation history and persisted caret and folds')
  await page.locator('[data-file="审阅.md"]').click()
  await title('审阅.md')
  await editor.focus()
  await press('Control+Home')
  await page.keyboard.insertText('本地')
  const modify=text=>page.evaluate(text=>{
    window.fixture.files['审阅.md']=text
    window.fixture.v++
    window.dispatchEvent(new Event('focus'))
  },text)
  await modify('原文\n中间\n外部')
  await page.locator('#disk-change [data-action=compare]').click()
  await dialog.locator('#comparison section').last().waitFor()
  assert.equal(await dialog.locator('#comparison section').count(),2)
  await dialog.locator('#comparison input').nth(1).check()
  await confirm()
  await dialog.getByText('确认合并结果',{exact:true}).waitFor()
  await confirm()
  await editor.filter({hasText:'外部'}).waitFor()
  assert.equal(await page.evaluate(()=>window.fixture.saves),0)
  assert.equal(await editor.innerText(),'本地原文\n中间\n外部')
  await act('save')
  await page.waitForFunction(()=>window.fixture.saves===1)
  assert.equal(await page.evaluate(()=>window.fixture.files['审阅.md']),'本地原文\n中间\n外部')
  await modify('磁盘新版本')
  await act('save')
  await dialog.locator('#comparison').waitFor()
  await dialog.locator('#cancel').click()
  assert.match(await editor.innerText(),/本地原文/)
  await page.locator('#disk-change [data-action=compare]').click()
  await dialog.getByRole('button',{name:'重新加载全部'}).click()
  await editor.filter({hasText:'磁盘新版本'}).waitFor()
  await press('Control+z')
  assert.match(await editor.innerText(),/本地原文/)
  assert.equal(await page.evaluate(()=>window.fixture.saves),1)
  assert.equal(await page.evaluate(()=>window.fixture.files['审阅.md']),'磁盘新版本')
  console.log('PASS external notification, selective merge, explicit save, conflict cancellation, reload and undo')
  await page.locator('#tabs .tab-select').filter({hasText:'第二.md'}).click()
  await act('read')
  await article.getByRole('button',{name:'折叠「重复」'}).last().click()
  await article.getByRole('button',{name:'展开「重复」'}).waitFor()
  await page.locator('#reader').evaluate(el=>el.scrollTop=420)
  await page.waitForTimeout(550)
  await page.reload()
  await title('第二.md')
  await article.getByRole('button',{name:'展开「重复」'}).waitFor()
  await page.waitForFunction(()=>Math.abs(document.querySelector('#reader').scrollTop-420)<3)
  console.log('PASS restored reader scroll and folded duplicate heading after reload')
}
