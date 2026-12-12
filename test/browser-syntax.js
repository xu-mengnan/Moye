async page => {
  // Exercise the bundled editor with a mock clipboard, without altering the user's clipboard.
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const act = name => page.locator('[data-action="' + name + '"]:visible').first().click({timeout:3000})
  await page.setViewportSize({width:1320,height:900})
  await page.evaluate(() => {
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text => { window.copied = text }}})
  })
  const source = [
    '# 技术笔记', '', '速度与动能 $E_k = \\frac{1}{2}mv^2$', '',
    '$$', '\\sum_{k=1}^n k = \\frac{n(n+1)}{2}', '$$', '',
    '```js', 'const double = x => x * 2', '```', '',
    '```mermaid', 'flowchart LR', 'A[开始] --> B{已保存？}', 'B -->|是| C[退出]', 'B -->|否| D[写入文件]', '```', ''
  ].join('\n')
  await act('new')
  await page.keyboard.insertText(source)
  for (const mode of ['live','read']) {
    if (mode === 'read') await act('read')
    const root = page.locator(mode === 'live' ? '.cm-content' : 'article')
    await root.locator('.diagram img').waitFor({timeout:4000})
    const svg = await root.locator('.diagram img').evaluate(img => decodeURIComponent(img.src))
    if (!svg.includes('写入文件') || !svg.includes('退出')) throw Error('Missing diagram branches')
    if ((await root.locator('.katex').count()) !== 2) throw Error('Missing formulas: ' + mode)
    if (await root.locator('.hljs-keyword').first().textContent() !== 'const') throw Error('Missing highlight: ' + mode)
    await page.evaluate(() => {window.copied = null})
    await root.locator('.copy-code').click({timeout:2500})
    if (await page.evaluate(() => window.copied?.trim()) !== 'const double = x => x * 2') throw Error('Copy error: ' + mode)
    await page.evaluate(() => document.fonts.ready)
    if (await page.evaluate(() => !Array.from(document.fonts).some(f => f.family.startsWith('KaTeX') && f.status === 'loaded'))) throw Error('Missing offline fonts')
  }
  await page.evaluate(() => {
    const original = URL.createObjectURL
    URL.createObjectURL = blob => {
      URL.createObjectURL = original
      window.generated = blob.text()
      return original.call(URL, blob)
    }
  })
  await page.locator('#menubar [data-menu=file]').click()
  await page.locator('#menu [data-action=html]').click()
  const html = await page.evaluate(() => window.generated)
  const preview = await page.context().newPage()
  try {
    await preview.route('**/*', route => { errors.push(route.request().url().slice(0,100)); return route.abort() })
    await preview.setContent(html)
    await preview.evaluate(() => document.fonts.ready)
    if (!await preview.locator('.diagram img').evaluate(img => img.naturalWidth > 0)) throw Error('Export diagram')
    if (!await preview.evaluate(() => Array.from(document.fonts).some(f => f.family.startsWith('KaTeX') && f.status === 'loaded'))) throw Error('Export fonts')
    if (await preview.locator('.copy-code,script').count()) throw Error('Export contains interactive controls')
  } finally { await preview.close() }
  if (errors.length) throw Error(errors.join(', '))
  return {modes:['live','read','export'],errors}
}
