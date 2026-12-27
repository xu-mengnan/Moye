import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {selectMenu} from './menubar-browser.mjs'

function verify(bytes) {
  const pdf=bytes.toString('latin1')
  assert.ok(pdf.startsWith('%PDF-1.7\n') && pdf.endsWith('%%EOF\n'))
  const xref=Number(pdf.match(/startxref\n(\d+)\n%%EOF/)[1])
  const rows=pdf.slice(xref).split('\n')
  assert.equal(rows[0],'xref')
  const count=Number(rows[1].split(' ')[1])
  for (let n=1;n<count;n++) {
    const offset=Number(rows[2+n].slice(0,10))
    assert.ok(pdf.startsWith(n+' 0 obj\n',offset),'Invalid xref '+n)
  }
  assert.match(pdf,/\/ToUnicode \d+ 0 R/)
  assert.doesNotMatch(pdf,/\/JavaScript\b|\/Launch\b|\/EmbeddedFile\b/)
  return pdf
}

export default async function pdfSmoke(page) {
  const act=id=>page.locator('[data-action="'+id+'"]:visible').first().click()
  const dialog=page.locator('#dialog'), panel=dialog.locator('#pdf-export')
  const primary=dialog.locator('footer .primary')
  const option=name=>panel.locator('[name="'+name+'"]')
  const open=async()=>{
    await selectMenu(page,'file','pdf')
    await panel.locator('canvas').waitFor()
  }
  const save=async()=>{
    const download=page.waitForEvent('download',{timeout:15000})
    await primary.click()
    const result=await download
    assert.match(result.suggestedFilename(),/\.pdf$/)
    return verify(await readFile(await result.path()))
  }
  await act('new')
  await act('source')
  const editor=page.locator('.cm-content')
  await editor.focus()
  const source='# 章节 🌳\n\n[查看](#API) 与 [示例](https://example.org/a)\n\n[TOC]\n\n## API\n\n正文\n\n## API\n\n末段'
  await page.keyboard.insertText(source)
  await open()
  await option('paper').selectOption('custom')
  await option('customW').fill('160')
  await option('customH').fill('220')
  await option('header').fill('不再沿用 {标题}')
  await option('footer').fill('{章节} {页码}/{总页数}')
  await panel.locator('summary').click()
  await panel.locator('#pdf-breaks input[type=search]').fill('API')
  const picks=panel.locator('#pdf-breaks label input')
  assert.equal(await picks.count(),2)
  await picks.last().check()
  const status=dialog.locator('#pdf-status')
  await status.filter({hasText:'共 3 页'}).waitFor()
  await panel.getByRole('button',{name:'下一页'}).click()
  await page.waitForFunction(()=>document.querySelector('.pdf-pages input').value==='2')
  await option('left').fill('64')
  await option('right').fill('64')
  await status.filter({hasText:'过大'}).waitFor()
  assert.ok(await primary.isDisabled())
  await option('left').fill('20')
  await option('right').fill('20')
  await status.filter({hasText:'共 3 页'}).waitFor()
  const pdf=await save()
  assert.equal((pdf.match(/\/Type \/Page\b/g)||[]).length,3)
  assert.match(pdf,/\/MediaBox \[0 0 453\.543 623\.622\]/)
  assert.match(pdf,/\/PageMode \/UseOutlines/)
  assert.equal((pdf.match(/\/Subtype \/Link/g)||[]).length,5)
  assert.match(pdf,/\/S \/URI/)
  assert.equal((pdf.match(/\/Title <feff004100500049>/g)||[]).length,2)
  assert.equal((await editor.locator('.cm-line').allTextContents()).join('\n'),source)
  await act('new')
  await editor.focus()
  await page.keyboard.insertText('只含普通文字，使用 $x^2$。\n\n~~~mermaid\nflowchart LR\n A --> B\n~~~')
  await open()
  assert.equal(await option('header').inputValue(),'{标题}')
  assert.equal(await option('paper').inputValue(),'custom')
  assert.ok(await option('toc').isDisabled())
  await page.setViewportSize({width:375,height:650})
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  const simple=await save()
  assert.doesNotMatch(simple,/\/Type \/Outlines/)
  assert.match(simple,/\/Subtype \/Image\b/)
  await page.setViewportSize({width:1240,height:830})
  await open()
  await dialog.locator('#cancel').click()
  assert.equal(await dialog.isVisible(),false)
  console.log('PASS PDF xref, outline, custom geometry, clickable TOC, selected page breaks, diagrams and mobile layout')
}
