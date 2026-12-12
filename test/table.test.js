import test from 'node:test'
import assert from 'node:assert/strict'
import { markdownTools } from '../src/markdown.js'
import { alignment, cell, changeTable, fill, parsePaste, parseTable, tableSource } from '../src/table.js'

const {render}=markdownTools(()=>'')
const doc='项目 | 描述 | 数量\n:---- | :---: | ---:\n**原文** | A\\|B | 10\n| 二 | 三 | 四 |'

test('editing one value keeps other rows, inline Markdown and escaped pipes intact',()=>{
  const grid=parseTable(doc)
  assert.equal(tableSource(grid),doc)
  assert.equal(cell(grid,1,1),'A|B')
  assert.deepEqual([0,1,2].map(c=>alignment(grid,c)),['left','center','right'])
  assert.ok(fill(grid,2,1,[['M|N']]))
  const source=tableSource(grid)
  assert.equal(source,doc.replace(' 三 ',' M\\|N '))
  assert.match(render(source),/<strong>原文<\/strong>/)
  assert.match(render(source),/M\|N/)
  assert.equal(cell(parseTable(source),2,1),'M|N')
})

test('spreadsheet paste expands both axes, preserves escaped quotes and avoids row breaks',()=>{
  const data=parsePaste('北京\t"高""铁"\r\n广州\t"二\r\n行"\r\n')
  assert.deepEqual(data,[['北京','高"铁'],['广州','二\n行']])
  const grid=parseTable(doc)
  assert.ok(fill(grid,2,2,data))
  assert.equal(grid.width,4)
  assert.equal(grid.rows.length,4)
  assert.equal(cell(grid,3,3),'二 行')
  assert.equal((render(tableSource(grid)).match(/<td\b/g)||[]).length,12)
  assert.deepEqual(parsePaste('A\tB\t\n1\t2\t\n'),[['A','B',''],['1','2','']])
})

test('row and column controls preserve a header, a valid delimiter and the last column',()=>{
  const grid=parseTable(doc)
  assert.equal(changeTable(grid,0,0,'removeRow'),null)
  assert.deepEqual(changeTable(grid,1,1,'before'),[1,1])
  assert.equal(cell(grid,1,2),'A|B')
  assert.deepEqual(changeTable(grid,1,1,'after'),[1,2])
  assert.deepEqual(changeTable(grid,1,2,'below'),[2,2])
  assert.deepEqual(changeTable(grid,2,2,'above'),[2,2])
  assert.equal(grid.rows.length,5)
  assert.deepEqual(changeTable(grid,1,2,'removeRow'),[1,2])
  assert.equal(grid.rows.length,4)
  while(grid.width>1) changeTable(grid,1,1,'removeColumn')
  assert.equal(changeTable(grid,1,0,'removeColumn'),null)
  for(const mode of ['center','right','left']) {
    changeTable(grid,1,0,mode)
    assert.equal(alignment(parseTable(tableSource(grid)),0),mode)
  }
  assert.match(render(tableSource(grid)),/<table>/)
})

test('ragged tables retain non-visible fields and cannot expand beyond the UI budget',()=>{
  const source='| A | B |\n| --- | --- |\n| short |\n| a | b | extra |'
  const grid=parseTable(source)
  assert.equal(tableSource(grid),source)
  assert.equal(fill(grid,99999,0,[['bad']]),false)
  assert.equal(tableSource(grid),source)
  assert.equal(fill(grid,1,1,[['second']]),true)
  const next=parseTable(tableSource(grid))
  assert.equal(cell(next,1,1),'second')
  assert.equal(cell(next,2,2),'extra')
  assert.equal(parseTable('a|b\n---'),null)
})

test('an open first cell can become empty or contain Markdown block markers safely',()=>{
  const grid=parseTable(doc)
  for (const value of ['', '# 标题', '> 提示', '- 列表','<img src=x>']) {
    fill(grid,1,0,[[value]])
    const html=render(tableSource(grid))
    assert.equal((html.match(/<td\b/g)||[]).length,6)
    assert.doesNotMatch(html,/<img/)
  }
})

test('a trailing backslash stays in its cell when inserting new delimiters',()=>{
  const doc='名称 | 目录\n--- | ---\n系统 | C:\\'
  const grid=parseTable(doc)
  assert.equal(tableSource(grid),doc)
  fill(grid,1,0,[['本机']])
  changeTable(grid,1,1,'after')
  const output=parseTable(tableSource(grid))
  assert.equal(cell(output,1,1),'C:\\')
  assert.equal(cell(output,1,2),'')
})
