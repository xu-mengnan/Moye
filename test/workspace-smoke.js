export default async page => {
  // Exercise the real UI without reading or saving any user files.
  const check = (value,message)=>{if(!value)throw Error(message)}
  const errors = []
  page.on('pageerror',err=>errors.push(err.message))
  await page.setViewportSize({width:1250,height:840})
  await page.evaluate(()=>{
    function note(title) {
      return {
        kind:'file',name:'文档.md',
        getFile:async()=>new File(['# '+title],'文档.md',{type:'text/markdown'}),
        async isSameEntry(other) {return this===other}
      }
    }
    const dir=(name,items)=>({kind:'directory',name,async *values(){yield*items}})
    window.showDirectoryPicker=async()=>dir('笔记',[dir('甲',[note('第一篇')]),dir('乙',[note('第二篇')])])
  })
  const click=(selector,name)=>page.locator(selector).getByRole('button',{name,exact:true}).click({timeout:4000})
  const tab=name=>click('#tabs',name)
  const open=async folder=>{
    await click('#folder-tree',folder)
    const selector='[data-file="'+folder+'/文档.md"]'
    await page.locator(selector).click()
    await page.locator(selector+'[aria-current=true]').waitFor({timeout:3000})
  }
  await click('#workspace','打开文件夹')
  await open('甲')
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('补充内容')
  await open('乙')
  await tab('文档.md · 甲')
  const body=()=>page.locator('.cm-content').innerText()
  check((await body()).includes('补充内容'),'Switching notes must retain edits')
  await tab('关闭标签 文档.md · 甲')
  await page.locator('.cm-content').filter({hasText:'第二篇'}).waitFor({timeout:3000})
  check((await body()).includes('第二篇'),'Closing a note should activate its neighbour')
  await page.locator('[data-file="甲/文档.md"]').click()
  await page.locator('[data-file="甲/文档.md"][aria-current=true]').waitFor({timeout:3000})
  check((await body()).includes('补充内容'),'Reopening a note should restore drafts')
  await click('#workspace','关闭文件夹')
  check(!await page.locator('#folder-tree').isVisible(),'Closing a folder hides the tree')
  check((await body()).includes('补充内容'),'Closing a folder must keep documents open')
  await page.setViewportSize({width:620,height:600})
  check(await page.locator('body').evaluate(body=>body.scrollWidth<=innerWidth),'Tabs must not widen the page')
  await page.waitForTimeout(650)
  await page.reload()
  await page.locator('#tabs .tab.active').waitFor({timeout:4000})
  check((await body()).includes('补充内容'),'Restored draft on application restart')
  check(!errors.length,errors.join('; '))
  return {tabs:await page.locator('#tabs .tab').count(),errors}
}
