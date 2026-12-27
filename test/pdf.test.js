import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults,dimensions,layoutPDF,mm} from '../src/pdf/layout.js'
import {wrap} from '../src/pdf/lines.js'
import {outlineTree} from '../src/pdf/file.js'

const metrics={
  glyph:(_,c)=>({width:c.codePointAt(0)<128?550:1000}),
  width:(s,face,size)=>Array.from(s).reduce((sum,c)=>sum+metrics.glyph(face,c).width*size/1000,0)
}
const paragraph=text=>({kind:'paragraph',runs:[{text}]})
const heading=(n,level=1)=>({kind:'heading',id:'section-'+n,title:'第 '+n+' 章',level,runs:[{text:'第 '+n+' 章',bold:true}]})
const book=(blocks,o={})=>layoutPDF({blocks},'测试书',{...defaults,...o},metrics)
const texts=page=>page.filter(i=>i.type==='text').map(i=>i.text)
const bare={toc:false,header:'',numbers:false}
test('PDF paper sizes, orientation and impossible margins',()=>{
  const geo=dimensions({...defaults,paper:'custom',customW:152,customH:234,landscape:true})
  assert.equal(geo.width,234*mm)
  assert.equal(geo.height,152*mm)
  assert.throws(()=>dimensions({...defaults,paper:'A5',left:65,right:65}),/页边距/)
  assert.throws(()=>dimensions({...defaults,paper:'custom',customH:NaN}),/纸张/)
  assert.throws(()=>dimensions({...defaults,size:99}),/字号/)
})

test('multiple TOC pages carry final 1-based page numbers and resolve to the actual heading',()=>{
  const blocks=[]
  for(let i=0;i<148;i++) blocks.push(heading(i,i%3+1),paragraph('章节正文 · '+i))
  const result=book(blocks,{paper:'A5',breakLevel:1,header:'书名 {标题}',footer:'页 {页码} 共 {总页数}'})
  assert.ok(result.tocCount>4)
  assert.equal(result.headings.length,148)
  const links=result.pages.slice(0,result.tocCount).flatMap(page=>page.filter(i=>i.type==='link'))
  assert.equal(links.length,148)
  for (let i=0;i<148;i++) {
    const target=result.targets.get(links[i].link.slice(1))
    assert.equal(target.page,Math.floor(i/3)+result.tocCount)
    assert.ok(texts(result.pages[target.page]).includes(target.title))
    const toc=result.pages.find(page=>page.includes(links[i]))
    const number=toc.find(t=>t.type==='text' && t.y>links[i].y && t.y<links[i].y+links[i].h && t.x>result.width-100)
    assert.equal(number.text,String(target.page+1))
  }
  for (const [i,page] of result.pages.entries()) {
    assert.ok(texts(page).includes('页 '+(i+1)+' 共 '+result.pages.length))
    assert.ok(texts(page).includes('书名 测试书'))
  }
  const tree=outlineTree(result.headings)
  assert.equal(tree.count,148)
  assert.equal(tree.children[0].children[0].children[0].title,'第 2 章')
  assert.equal(tree.children.at(-1).count,0)
})

test('selected breaks are independent of TOC depth, duplicate captions and bookmarks',()=>{
  const blocks=[heading(1),paragraph('第一段'),{...heading(2,4),title:'同名'},paragraph('二'),
    {...heading(3,4),title:'同名'},paragraph('三')]
  const result=book(blocks,{depth:1,breaks:new Set(['section-3']),outline:false})
  assert.equal(result.pages[0].filter(i=>i.type==='link').length,1)
  assert.deepEqual(result.headings.map(h=>h.page),[1,1,2])
  assert.equal(result.outline,false)
  assert.deepEqual(book([paragraph('无标题')],bare).pages.map(texts),[['无标题']])
})

test('keep a heading with following content, fit an oversized image, and wrap code losslessly',()=>{
  const code='const value = "'+'中a🌳b'.repeat(300)+'"'
  const blocks=Array.from({length:30},()=>paragraph('段落'))
  blocks.push(heading(1),paragraph('这里是第一行'),heading(2),{kind:'paragraph',runs:[
    {src:{width:600,height:8000,natural:450},display:true}]},{kind:'code',runs:[{text:code,mono:true}]})
  const result=book(blocks,{...bare,paper:'A5'})
  assert.ok(texts(result.pages[result.headings[0].page]).includes('这里是第一行'))
  const image=result.pages[result.headings[1].page].find(i=>i.type==='image')
  assert.ok(image.y+image.h<=result.height-20*mm+.01)
  assert.equal(result.pages.flat().filter(i=>i.face==='mono').map(i=>i.text).join(''),code)
  for (const line of wrap([{text:code}],145,11,metrics,{code:true})) assert.ok(line.w<=145+.01)
})

test('multi-page tables repeat headers, keep normal rows intact and retain an oversized row',()=>{
  const cell=text=>({runs:[{text}]})
  const rows=[[cell('序号'),cell('表头')]]
  for(let i=0;i<86;i++) rows.push([cell(String(i)),cell('数据'+i)])
  rows.push([cell('末行'),cell('上'.repeat(2750)+'终')])
  const result=book([{kind:'table',rows}],{...bare,paper:'A5'})
  assert.ok(result.pages.length>4)
  for (const page of result.pages) {
    assert.deepEqual(texts(page).slice(0,2),['序号','表头'])
    for(const i of page) assert.ok(i.y+(i.h||0)<=result.height-20*mm+.01)
  }
  assert.deepEqual(result.pages.flatMap(texts).filter(s=>s.startsWith('数据')),
    Array.from({length:86},(_,i)=>'数据'+i))
  assert.equal(result.pages.flatMap(texts).join('').match(/上/g).length,2750)
  assert.ok(texts(result.pages.at(-1)).at(-1).endsWith('终'))
})
