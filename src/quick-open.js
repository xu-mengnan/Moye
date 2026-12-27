import {icon} from './icons.js'
import {walkWorkspace} from './workspace-scan.js'

const normalize=text=>text.normalize('NFKC').toLowerCase().replaceAll('\\','/')

// Filename matches beat directory matches. Consecutive characters and word
// starts outrank scattered matches, with the shortest gap preferred.
export function fuzzyScore(value,query) {
  if (!query) return 0
  if (value===query) return 12000
  const index=value.indexOf(query)
  if (index>=0) return (index?8000:10000)-Math.min(index,200)-value.length*.01
  let next=0,score=0
  for (const c of query) {
    if (c===' ') continue
    const pos=value.indexOf(c,next)
    if (pos===-1) return -Infinity
    score+=(pos===next?18:0)+(pos===0||/[ ._/-]/.test(value[pos-1])?12:0)-Math.min(20,pos-next)
    next=pos+c.length
  }
  return 4200+Math.max(-900,Math.min(score,1700))-value.length*.01
}

export function rankFiles(items,raw,cap=100) {
  const query=normalize(raw.trim()),found=[]
  for (const item of items) {
    const base=query?Math.max(fuzzyScore(item.filename,query),fuzzyScore(item.searchPath,query)-3200):0
    if (!Number.isFinite(base)) continue
    const score=base+(item.pinned?400:0)+(item.recent!=null?200-Math.min(item.recent,199):0)
    found.push({item,score})
  }
  found.sort((a,b)=>b.score-a.score)
  return {count:found.length,items:found.slice(0,cap).map(v=>v.item)}
}

function entry(item,doc,edit,places,order) {
  const name=doc?.name || item.name
  const path=item.relative || doc?.path || doc?.relativePath || name
  return {item,doc,edit,name,path,filename:normalize(name),searchPath:normalize(path),
    recent:doc?order.get(doc.id):null,pinned:doc && places.pinned(doc)}
}

export async function quickOpen({root,docs,places,entries,relativeOf,key,modal,resolveHandle,open,jump,showEdits}) {
  const pending=modal('快速打开','<div id="quick-open">'+
    '<div class="modes" role="group" aria-label="快速打开范围"><button type="button">文稿</button><button type="button">最近编辑</button></div>'+
    '<input type="search" placeholder="输入文件名或路径，可只输入部分字符" aria-label="快速搜索文稿" role="combobox" aria-expanded="true" aria-controls="quick-results" maxlength="240" autocomplete="off" spellcheck="false" autofocus>'+
    '<div id="quick-results" role="listbox" aria-label="文稿结果"></div>'+
    '<div class="quick-status" role="status"></div><small>↑ ↓ 选择　Enter 打开　Esc 关闭</small></div>')
  const panel=document.querySelector('#quick-open'),input=panel.querySelector('input')
  const modes=panel.querySelectorAll('.modes button')
  const list=panel.querySelector('#quick-results'),status=panel.querySelector('.quick-status')
  const stopped=()=>!panel.isConnected || !panel.closest('dialog[open]')
  const order=places.order(),documents=[],seen=new Set()
  const locations=places.history().map(({doc,edit})=>entry({},doc,edit,places,order))
  let edits=!!showEdits,selection=0,rows=[],choice,loading=!!root,remark='',timer,userSelected=false,started=false
  function choose(i) {
    if (!rows.length) return
    list.children[selection]?.setAttribute('aria-selected','false')
    selection=(i+rows.length)%rows.length
    const row=list.children[selection]
    input.setAttribute('aria-activedescendant',row.id)
    row.setAttribute('aria-selected','true')
    row.scrollIntoView({block:'nearest'})
  }
  function accept(item) {
    if (!item || stopped()) return
    choice=item
    panel.closest('dialog').close()
  }
  function display(preserve=false) {
    if (stopped()) return
    const old=preserve && userSelected && rows[selection]
    const source=edits?locations:documents
    const result=rankFiles(source,input.value)
    rows=result.items
    if (edits) rows.sort((a,b)=>source.indexOf(a)-source.indexOf(b))
    const fragment=document.createDocumentFragment()
    for (const [i,item] of rows.entries()) {
      const row=document.createElement('button')
      row.id='quick-'+i
      row.type='button'
      row.tabIndex=-1
      row.setAttribute('role','option')
      row.setAttribute('aria-selected','false')
      row.innerHTML=icon(item.edit?'clock':item.pinned?'pin':'file')
      const label=document.createElement('span'),name=document.createElement('b'),path=document.createElement('small')
      name.textContent=item.name
      const fallback=item.doc?(/^sample-\d+$/.test(item.doc.id)?'示例文稿':'本地草稿'):root?.name
      path.textContent=item.path===item.name?(item.doc?.path || item.doc?.relativePath || fallback):item.path
      row.title=item.doc?.path || item.doc?.relativePath || item.path
      label.append(name,path)
      row.append(label)
      const note=document.createElement('em')
      if (item.edit) note.textContent='第 '+item.edit.line+' 行 · '+item.edit.column+' 列'
      else if (item.pinned) note.textContent='已固定'
      else if (item.doc && item.recent===0) note.textContent='当前文稿'
      else if (item.recent!=null) note.textContent='最近文稿'
      if (note.textContent) row.append(note)
      row.onmousedown=e=>e.preventDefault()
      row.onclick=()=>accept(item)
      fragment.append(row)
    }
    list.replaceChildren(fragment)
    list.scrollTop=0
    input.removeAttribute('aria-activedescendant')
    const noHits=edits?'没有匹配的编辑位置':'没有匹配的文稿'
    const more=result.count>rows.length?' · 显示前 '+rows.length+' 项':''
    status.textContent=(result.count?result.count+(edits?' 处编辑位置':' 篇文稿'):noHits)+more+
      (edits?'':loading?' · 正在读取文件名…':remark)
    choose(old?Math.max(0,rows.indexOf(old)):0)
  }
  function updateMode(value) {
    edits=value
    clearTimeout(timer)
    timer=null
    modes.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===Number(edits))))
    userSelected=false
    display()
    input.focus()
    input.select()
    // The edit history is local. Don't enumerate a folder until the user
    // actually asks for filenames.
    if (!edits && !started) {
      started=true
      scan().catch(err=>{
        loading=false
        remark=' · '+(err.message || '文件夹读取失败')
        if (!edits) display(true)
      })
    }
  }
  modes.forEach((button,i)=>button.onclick=()=>updateMode(i===1))
  input.oninput=()=>{
    clearTimeout(timer)
    userSelected=false
    if (!edits && documents.length>1000) timer=setTimeout(()=>{timer=null;display()},70)
    else display()
  }
  input.onkeydown=e=>{
    if (e.isComposing || e.keyCode===229) return
    if (e.key==='Escape') {
      e.preventDefault()
      panel.closest('dialog').close()
      return
    }
    if (['Enter','ArrowUp','ArrowDown'].includes(e.key)) {
      e.preventDefault()
      if (timer) {clearTimeout(timer);timer=null;display(true)}
      if(e.key==='Enter') accept(rows[selection])
      else {
        userSelected=true
        choose(selection+(e.key==='ArrowUp'?-1:1))
      }
    }
  }
  function addDocs() {
    documents.length=0
    seen.clear()
    for (const doc of docs) {
      const relative=relativeOf(doc)
      if (relative) seen.add(key(relative))
      documents.push(entry({relative},doc,null,places,order))
    }
  }
  async function scan() {
    if (!root) return
    if (root.handle?.resolve) {
      await Promise.all(docs.map(resolveHandle))
      if (stopped()) return
      addDocs()
    }
    let last=performance.now()
    const result=await walkWorkspace({root,entries,stopped,visit(item) {
      if (seen.has(key(item.relative))) return
      documents.push(entry(item,null,null,places,order))
    },progress(){
      if (!edits && performance.now()-last>240) {display(true);last=performance.now()}
    }})
    if (stopped()) return
    loading=false
    remark=(result.limited?' · 达到 50,000 个条目上限':'')+(result.errors.length?' · 跳过 '+result.errors.length+' 个目录':'')
    if (!edits) display(true)
  }
  addDocs()
  updateMode(edits)
  await pending
  clearTimeout(timer)
  if (choice?.edit) return jump(choice)
  if (choice) return open(root,choice)
}
