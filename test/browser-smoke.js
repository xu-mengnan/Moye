export default async page => {
  // Run against the local release in a fresh disposable Playwright session.
  const check = (ok, message) => { if (!ok) throw Error(message) }
  const errors = []
  page.on('pageerror',e => errors.push(e.message))
  const act = id=>page.locator('[data-action="'+id+'"]:visible').first().click({timeout:4000})
  const pressed = key=>page.keyboard.press(key)
  const content = page.locator('.cm-content')
  const source = () => content.locator('.cm-line').allTextContents()
  await page.setViewportSize({width:1320,height:870})
  await content.waitFor()
  check(await page.locator('.live-image').evaluate(img=>img.naturalWidth>0),'Missing cover')
  await page.getByRole('checkbox').nth(2).click()
  await act('source')
  check((await source()).some(line=>line.includes('- [x] 整理背包')),'Task state')
  await act('live')
  await act('new')
  await page.keyboard.insertText('# 初稿\n\n保留我')
  await pressed('Shift+Home')
  await pressed('Control+b')
  for (const redo of ['Control+Shift+z','Control+y']) {
    await pressed('Control+z')
    check((await source()).at(-1)==='保留我','Undo must leave text')
    await pressed(redo)
    check((await source()).at(-1)==='**保留我**','Redo must restore formatting')
  }
  await act('read')
  check(await page.locator('article strong').innerText()==='保留我','Reading mode')
  await page.waitForTimeout(650)
  await page.reload()
  await page.locator('#reader article strong').waitFor()
  check(await page.locator('article strong').innerText()==='保留我','Restored reading mode')
  await act('source')
  await content.waitFor()
  const actual = (await source()).join('\n')
  check(actual==='# 初稿\n\n**保留我**','Restored draft: '+actual)
  await page.evaluate(()=>{ window.showSaveFilePicker=undefined })
  const download = page.waitForEvent('download',{timeout:6000})
  await act('save')
  const saved = await download
  check(saved.suggestedFilename().endsWith('.md'),'Fallback download')
  check(errors.length===0,errors.join('; '))
  return { restored:actual, file:saved.suggestedFilename(), errors }
}
