import { WidgetType } from '@codemirror/view'
import { undo, redo, undoDepth, isolateHistory } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
import { icon } from './icons.js'

// Keep each field's original source, including its padding. Splitting on
// every pipe would corrupt escaped pipes in text, links and inline code.
function splitRow(line) {
  const cells=[]
  let start=0
  for (let i=0;i<line.length;i++) {
    if (line[i]==='|' && line[i-1]!=='\\') {
      cells.push(line.slice(start,i))
      start=i+1
    }
  }
  cells.push(line.slice(start))
  const left=cells.length>1 && !cells[0].trim() ? cells.shift()+'|' : ''
  const right=cells.length>1 && !cells.at(-1).trim() ? '|'+cells.pop() : ''
  return {left,cells,right}
}
function joinRow({left,cells,right}) {
  // Closing an open row must not turn its final backslash into an escaped pipe.
  const fields=cells.map((value,i)=>value.endsWith('\\') && (right || i<cells.length-1)
    ? value+' ' : value)
  return left+fields.join('|')+right
}
const emptyRow=width=>({left:'|', cells:Array(width).fill('  '), right:'|'})
const alignments={left:':---',center:':---:',right:'---:'}

function setField(row,column,text) {
  const {cells}=row
  const old=cells[column]
  const value=text.replaceAll('|','\\|').replace(/\r\n?|\n/g,' ')
  if (old.trim()===value) return
  cells[column]=' '+value+' '
  // An empty first/last field, heading marker or list marker in an open
  // row could otherwise change the table into a different Markdown block.
  row.left ||= '|'
  row.right ||= '|'
}

// The modal renders actual input elements. Refuse oversized expansions
// before allocating them, leaving the original Markdown editable as text.
const fits=(height,width)=>height*width<=16000
export function parseTable(source) {
  const rows=source.split('\n').map(splitRow)
  const [divider]=rows.splice(1,1)
  if (!divider || rows[0].cells.length!==divider.cells.length ||
      divider.cells.some(c=>!/^:?-+:?$/.test(c.trim()))) return null
  const width=rows.reduce((n,row)=>Math.max(n,row.cells.length),0)
  if (!width || !fits(rows.length,width)) return null
  return {rows,divider,width}
}
export function tableSource(grid) {
  const [header,...body]=grid.rows
  return [header,grid.divider,...body].map(joinRow).join('\n')
}
export function cell(grid,r,c) {
  return (grid.rows[r].cells[c] ?? '').trim().replaceAll('\\|','|')
}
export function alignment(grid,c) {
  const rule=grid.divider.cells[c]?.trim() || ''
  return rule.endsWith(':') ? rule.startsWith(':') ? 'center' : 'right' : 'left'
}

function extend(row,width,field='  ') {
  if (row.cells.length>=width) return
  row.left ||= '|'
  row.right ||= '|'
  while (row.cells.length<width) row.cells.push(field)
}
function resize(grid,height,width) {
  if (!fits(height,width)) return false
  grid.width=width
  extend(grid.rows[0],width)
  extend(grid.divider,width,' --- ')
  while (grid.rows.length<height) grid.rows.push(emptyRow(width))
  return true
}

export function fill(grid,r,c,data) {
  const height=Math.max(grid.rows.length,r+data.length)
  const width=data.reduce((max,row)=>Math.max(max,c+row.length),grid.width)
  if (!resize(grid,height,width)) return false
  data.forEach((values,i)=>{
    const row=grid.rows[r+i]
    extend(row,c+values.length)
    values.forEach((value,j)=>setField(row,c+j,value))
  })
  return true
}

export function changeTable(grid,r,c,action) {
  const {rows,width,divider}=grid
  if (action==='removeRow') {
    if (r===0) return null
    rows.splice(r,1)
    r=Math.min(r,rows.length-1)
  } else if (action==='above' || action==='below') {
    if (!fits(rows.length+1,width)) return null
    r=Math.max(1,r+(action==='below' ? 1 : 0))
    rows.splice(r,0,emptyRow(width))
  } else if (Object.hasOwn(alignments,action)) {
    resize(grid,rows.length,width)
    setField(divider,c,alignments[action])
  } else {
    const remove=action==='removeColumn'
    if (!remove && action!=='before' && action!=='after') return null
    if (remove ? width===1 : !fits(rows.length,width+1)) return null
    if (action==='after') c++
    for (const row of [...rows,divider]) {
      const blank=row===divider ? ' --- ' : '  '
      extend(row,width,blank)
      if (remove) row.cells.splice(c,1)
      else row.cells.splice(c,0,blank)
      row.left ||= '|'
      row.right ||= '|'
    }
    grid.width+=remove ? -1 : 1
    c=Math.min(c,grid.width-1)
  }
  return [r,c]
}

// Spreadsheet clipboards use tabs, CRLF and optional CSV-style quoting.
export function parsePaste(text) {
  const rows=[]
  let row=[], value='', quoted=false
  text=text.replace(/\r\n?/g,'\n').replace(/\n$/,'')
  for (let i=0;i<text.length;i++) {
    const ch=text[i]
    if (quoted && ch==='"') {
      if (text[i+1]==='"') {value+='"'; i++}
      else quoted=false
    } else if (!quoted && ch==='"' && !value) quoted=true
    else if (!quoted && (ch==='\t' || ch==='\n')) {
      row.push(value)
      value=''
      if (ch==='\n') {rows.push(row); row=[]}
    } else value+=ch
  }
  if (quoted) return text.split('\n').map(line=>line.split('\t'))
  row.push(value)
  rows.push(row)
  return rows
}

export class Table extends WidgetType {
  constructor(md,render) { super(); this.md=md; this.render=render }
  eq(other) { return other.md===this.md }
  toDOM(view) {
    const box=document.createElement('div')
    box.className='prose live-table'
    box.title='点击单元格编辑表格'
    box.innerHTML=this.render(this.md)
    box.addEventListener('mousedown', e=>e.preventDefault())
    box.addEventListener('click', e=>{
      e.preventDefault()
      const cell=e.target.closest('td,th')
      const start=view.posAtDOM(box)
      openGrid(view,start,this.md,cell?.parentElement.rowIndex ?? 0,cell?.cellIndex ?? 0)
    })
    return box
  }
}

export function editTableAt(view,position) {
  const tree=ensureSyntaxTree(view.state,position,75)
  for (let n=tree?.resolveInner(position,1);n;n=n.parent) {
    if (n.name==='Table') {
      openGrid(view,n.from,view.state.sliceDoc(n.from,n.to),0,0)
      break
    }
  }
}

const tools=[
  [['above','上方插行'],['below','下方插行'],['removeRow','删行']],
  [['before','左侧插列'],['after','右侧插列'],['removeColumn','删列']],
  [['left','左对齐'],['center','居中'],['right','右对齐']]
]
const sizeWarning='表格超过 16,000 个单元格，请在源码模式中编辑'
function openGrid(view,from,source,r,c) {
  if (view.state.readOnly || document.querySelector('#table-editor[open]') ||
      view.state.sliceDoc(from,from+source.length)!==source) return
  let grid=parseTable(source)
  if (!grid) {
    view.dispatch({selection:{anchor:from},scrollIntoView:true})
    view.focus()
    return
  }
  view.contentDOM.blur()
  const dialog=document.createElement('dialog')
  dialog.id='table-editor'
  dialog.setAttribute('aria-labelledby','grid-title')
  const button=(key,title,image)=>'<button type="button" data-grid="'+key+
    '" title="'+title+'" aria-label="'+title+'">'+(image ? icon(image) : title)+'</button>'
  // All markup here is static. User text is only assigned via input.value.
  dialog.innerHTML='<h2 id="grid-title">'+icon('table')+'编辑表格<span></span>'+
    '<div class="push">'+button('undo','撤销表格修改','undo')+button('redo','重做表格修改','redo')+
    button('done','关闭表格','close')+'</div></h2>'+
    '<div class="grid-tools">'+tools.map(group=>'<div>'+group.map(entry=>button(...entry)).join('')+'</div>').join('')+'</div>'+
    '<div class="grid-scroll"><table aria-label="编辑单元格"></table></div>'+
    '<footer><span role="status"></span><button type="button" class="primary" data-grid="done">完成</button></footer>'
  document.body.append(dialog)
  const table=dialog.querySelector('table')
  const summary=dialog.querySelector('h2 span')
  const status=dialog.querySelector('footer span')
  const control=key=>dialog.querySelector('[data-grid="'+key+'"]')
  const hint='Tab 换格 · Enter 换行 · 可粘贴多行多列 · 修改即时写入文稿'
  let doc=view.state.doc, fresh=true, edits=0, undos=0
  function active() {
    // A native open event or a document reload can replace the entire state.
    if (!dialog.open || view.state.doc!==doc || view.state.readOnly) {
      dialog.close()
      return false
    }
    return true
  }
  function controls() {
    summary.textContent=grid.rows.length+' 行 × '+grid.width+' 列'
    control('undo').disabled=!edits
    control('redo').disabled=!undos
    control('above').disabled=control('removeRow').disabled=r===0
    control('removeColumn').disabled=grid.width===1
    for (const side of Object.keys(alignments)) control(side).setAttribute('aria-pressed',side===alignment(grid,c))
    status.textContent=hint
  }
  function focusCell() {
    const field=table.rows[r].cells[c].firstChild
    field.focus({preventScroll:true})
    field.select()
    field.scrollIntoView({block:'nearest',inline:'nearest'})
  }
  function paint() {
    table.style.minWidth=(grid.width*136)+'px'
    const body=document.createElement('tbody')
    for (let row=0;row<grid.rows.length;row++) {
      const tr=body.insertRow()
      for (let col=0;col<grid.width;col++) {
        const td=document.createElement(row ? 'td' : 'th')
        const field=document.createElement('input')
        field.setAttribute('aria-label',(row ? '第 '+(row+1)+' 行' : '表头')+'第 '+(col+1)+' 列')
        field.spellcheck=false
        field.value=cell(grid,row,col)
        field.style.textAlign=alignment(grid,col)
        td.append(field)
        tr.append(td)
      }
    }
    table.replaceChildren(body)
    if (!dialog.open) {
      const row=r, column=c
      dialog.showModal()
      r=row
      c=column
    }
    controls()
    focusCell()
  }
  // Keep the document, autosaved draft and undo stack current on every
  // input. A minimal patch keeps bookmarks outside the edited area stable.
  function commit(typing=false) {
    const next=tableSource(grid)
    if (next===source) return
    let left=0, end=source.length, tail=next.length
    while (left<Math.min(end,tail) && next[left]===source[left]) left++
    while (end>left && tail>left && source[end-1]===next[tail-1]) {end--; tail--}
    const depth=undoDepth(view.state)
    view.dispatch({changes:{from:from+left,to:from+end,insert:next.slice(left,tail)},
      annotations:fresh || !typing ? isolateHistory.of('before') : undefined,
      userEvent:typing ? 'input.type' : 'input.table'})
    source=next
    doc=view.state.doc
    fresh=!typing
    const after=undoDepth(view.state)
    if (after!==depth) edits=Math.min(after,edits+1)
    undos=0
    controls()
  }
  function step(back) {
    if (!(back ? edits : undos)) return
    if (!(back ? undo : redo)(view)) return
    source=view.state.sliceDoc(from,from+source.length+view.state.doc.length-doc.length)
    doc=view.state.doc
    grid=parseTable(source)
    if (!grid) {dialog.close();return}
    edits+=back ? -1 : 1
    undos+=back ? 1 : -1
    r=Math.min(r,grid.rows.length-1)
    c=Math.min(c,grid.width-1)
    paint()
  }
  function modify(action) {
    if (action==='done') {dialog.close();return}
    if (!active()) return
    if (action==='undo' || action==='redo') return step(action==='undo')
    const position=changeTable(grid,r,c,action)
    if (!position) {status.textContent=sizeWarning;return}
    r=position[0]
    c=position[1]
    commit()
    paint()
  }
  dialog.onclick=e=>{
    const tool=e.target.closest('button')
    if (tool) modify(tool.dataset.grid)
  }
  dialog.onclose=()=>dialog.remove()
  table.addEventListener('focusin',e=>{
    const td=e.target.closest('th,td')
    if (!td) return
    r=td.parentElement.rowIndex
    c=td.cellIndex
    fresh=true
    controls()
  })
  table.oninput=e=>{
    if (!active()) return
    fill(grid,r,c,[[e.target.value]])
    commit(true)
  }
  table.onpaste=e=>{
    const text=e.clipboardData?.getData('text/plain')
    if (!text || !/[\t\n\r]/.test(text)) return
    e.preventDefault()
    if (!active()) return
    if (!fill(grid,r,c,parsePaste(text))) {status.textContent=sizeWarning;return}
    commit()
    paint()
  }
  dialog.onkeydown=e=>{
    if (e.isComposing || e.keyCode===229 || !active()) return
    if (e.ctrlKey || e.metaKey) {
      const key=e.key.toLowerCase()
      if (key==='z' || key==='y') {
        e.preventDefault()
        step(key==='z' && !e.shiftKey)
      } else if (key==='s') {
        e.preventDefault()
        dialog.close()
        if (e.shiftKey) view.dom.dispatchEvent(new KeyboardEvent('keydown',{
          key:e.key,ctrlKey:e.ctrlKey,metaKey:e.metaKey,shiftKey:true,bubbles:true,cancelable:true
        }))
        else document.querySelector('[data-action=save]').click()
      }
      return
    }
    if (e.key!=='Tab' && e.key!=='Enter' || e.target.tagName!=='INPUT') return
    e.preventDefault()
    const next=r*grid.width+c+(e.shiftKey ? -1 : 1)*(e.key==='Tab' ? 1 : grid.width)
    if (next<0) return
    if (next>=grid.rows.length*grid.width) {
      if (!fits(grid.rows.length+1,grid.width)) {status.textContent=sizeWarning;return}
      if (e.key==='Tab') c=0
      modify('below')
    } else {
      r=Math.floor(next/grid.width)
      c=next%grid.width
      focusCell()
    }
  }
  r=Math.min(r,grid.rows.length-1)
  c=Math.min(c,grid.width-1)
  paint()
}
