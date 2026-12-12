import {icon} from './icons.js'
import {join} from './tree-operations.js'

export const maxSearchBytes = 16 * 1024 * 1024
const maxHits = 500, maxEntries = 50000

// Use offsets in the original UTF-16 string. Lowercasing entire lines would
// shift the editor selection for letters whose case mapping changes length.
export function* matches(text, query, exact=false) {
  if (!query) return
  const pattern = new RegExp(query.replace(/[.*+?^$()|[\]\\]/g,'\\$&'), exact?'gu':'giu')
  let start=0, line=1, end=text.indexOf('\n')
  for (const match of text.matchAll(pattern)) {
    const pos=match.index, after=pos+match[0].length
    while (end>=0 && end<pos) {
      start=end+1
      end=text.indexOf('\n',start)
      line++
    }
    const last=end<0 ? text.length : end
    yield {line,column:pos-start+1,length:match[0].length,query:match[0],
      before:(pos-start>36?'…':'')+text.slice(Math.max(start,pos-36),pos),
      after:text.slice(after,Math.min(last,after+60))+(last-after>60?'…':'')}
  }
}

// Only keep one file's text in memory at a time. A superseded search must
// never append results, even if a slow filesystem request finishes late.
export async function scan({source, buffers, entries, read, key, query, exact, signal, found,
  progress=()=>{}, limit=maxHits, entryLimit=maxEntries}) {
  const stats={hits:0,files:0,skipped:0,limited:'',errors:[]}
  const skip=(path,err)=>{
    stats.skipped++
    if (stats.errors.length<5) stats.errors.push(path+' · '+(err.message || String(err)))
  }
  let lastYield=performance.now(), seen=0
  async function pause() {
    if (performance.now()-lastYield<18) return
    progress(stats)
    await new Promise(resolve=>setTimeout(resolve,0))
    lastYield=performance.now()
  }
  function inspect(item,text) {
    stats.files++
    for (const hit of matches(text,query,exact)) {
      if (signal.aborted) return
      if (stats.hits===limit) {
        stats.limited='仅显示前 '+limit+' 处匹配，请缩小搜索范围'
        return
      }
      stats.hits++
      found({...hit,item})
    }
  }
  const handled=new Set()
  for (const item of buffers) {
    if (signal.aborted || stats.limited) return stats
    if (item.relative) handled.add(key(item.relative))
    try {
      const text=item.read ? await item.read() : item.doc.text
      if (signal.aborted) break
      inspect(item,text)
    } catch (err) {skip(item.relative || item.doc.path || item.doc.name,err)}
    await pause()
  }
  const pending=source ? [source] : []
  while (pending.length && !signal.aborted && !stats.limited) {
    const folder=pending.pop()
    let children
    try { children=await entries(folder,signal) }
    catch (err) {skip(folder.relative||folder.name,err);continue}
    for (const child of children) {
      if (signal.aborted || stats.limited) break
      if (++seen>entryLimit) {
        stats.limited='目录超过 '+entryLimit+' 项，请打开子目录重试'
        break
      }
      const relative=join(folder.relative,child.name)
      const item={...child,relative,id:source.id}
      if (child.directory) pending.push(item)
      else if (!handled.has(key(relative))) {
        try {
          const text=await read(item)
          if (signal.aborted) break
          inspect(item,text)
        } catch (err) {skip(relative,err)}
      }
      await pause()
    }
  }
  return stats
}

export function workspaceSearch({root,buffers,entries,read,key,open,error}) {
  const dialog=document.createElement('dialog')
  dialog.id='workspace-search'
  dialog.setAttribute('aria-labelledby','workspace-search-title')
  dialog.innerHTML='<h2 id="workspace-search-title">全文搜索<button type="button" class="push icon-btn" aria-label="关闭全文搜索">'+icon('close')+'</button></h2>'+
    '<div class="query"><input type="search" aria-label="搜索文档正文" autocomplete="off" spellcheck="false" maxlength="300" placeholder="输入正文关键词…" autofocus>'+
    '<button class="primary">搜索</button></div>'+
    '<div class="options"><select aria-label="搜索范围"><option value="all">文件夹和已打开文稿</option><option value="folder">仅当前文件夹</option><option value="tabs">仅已打开文稿</option></select>'+
    '<label><input type="checkbox"> 区分大小写</label></div>'+
    '<div class="summary" role="status"></div><details hidden><summary>查看跳过原因</summary><pre></pre></details>'+
    '<div class="search-hits" role="group" aria-label="全文搜索结果"></div>'+
    '<small><kbd>↑</kbd> <kbd>↓</kbd> 选择　<kbd>Enter</kbd> 跳转　<kbd>Esc</kbd> 关闭</small>'
  document.body.append(dialog)
  const find=s=>dialog.querySelector(s)
  const input=find('input[type=search]'), action=find('.primary'), scope=find('select')
  const exact=find('input[type=checkbox]'), summary=find('.summary'), errors=find('details')
  const hits=find('.search-hits')
  let task, timer, selected, source, lastSource
  const describe=stats=>stats.files+' 篇文稿 · '+stats.hits+' 处匹配'+(stats.skipped?' · 跳过 '+stats.skipped+' 项':'')
  function stop() {
    clearTimeout(timer)
    task?.abort()
    task=null
    action.textContent='搜索'
  }
  function select(index) {
    if (!hits.childElementCount) return
    selected?.removeAttribute('aria-current')
    selected=hits.children[(index+hits.childElementCount)%hits.childElementCount]
    selected.setAttribute('aria-current','true')
    selected.scrollIntoView({block:'nearest'})
  }
  function append(hit) {
    const row=document.createElement('button')
    row.type='button'
    row.className='search-hit'
    const name=document.createElement('strong'), location=document.createElement('span')
    name.textContent=hit.item.relative || hit.item.doc.path || hit.item.doc.relativePath || hit.item.doc.name
    name.title=name.textContent
    location.textContent='第 '+hit.line+' 行 · '+hit.column+' 列'
    const text=document.createElement('span'), highlight=document.createElement('mark')
    highlight.textContent=hit.query
    text.append(hit.before,highlight,hit.after)
    row.append(name,location,text)
    row.onclick=()=>{
      stop()
      dialog.close()
      open(source,hit).catch(error)
    }
    hits.append(row)
    if (!selected) select(0)
  }
  function reset() {
    stop()
    hits.replaceChildren()
    selected=null
    errors.hidden=true
    errors.open=false
    errors.querySelector('pre').textContent=''
    summary.textContent=source && scope.value!=='tabs' ? '搜索「'+source.name+'」中的文稿，单个磁盘文件上限 16 MiB' :
      '搜索已打开的文稿，包含未保存的修改'
    action.disabled=!input.value
  }
  async function run() {
    reset()
    if (!input.value || !dialog.open) return
    const controller=task=new AbortController(), signal=controller.signal
    summary.textContent='正在搜索…'
    action.textContent='停止'
    try {
      const stats=await scan({source:scope.value==='tabs'?null:source,
        buffers:await buffers(scope.value), entries,read,key,query:input.value,exact:exact.checked,signal,found:append,
        progress:stats=>{if (!signal.aborted) summary.textContent='正在搜索 · '+describe(stats)}})
      if (signal.aborted) return
      summary.textContent=describe(stats)+(stats.limited?' · '+stats.limited:'')
      errors.hidden=!stats.skipped
      errors.querySelector('pre').textContent=stats.errors.join('\n')+(stats.skipped>stats.errors.length?'\n…':'')
    } catch (err) {
      if (!signal.aborted) summary.textContent='搜索失败 · '+err.message
    } finally {
      if (!signal.aborted) stop()
    }
  }
  input.oninput=event=>{
    reset()
    if (!event.isComposing && input.value) timer=setTimeout(run,280)
  }
  input.oncompositionend=()=>input.oninput({isComposing:false})
  scope.onchange=exact.onchange=run
  action.onclick=()=>{
    if (!task) return run()
    stop()
    summary.textContent='已停止搜索 · 已找到 '+hits.childElementCount+' 处匹配'
  }
  dialog.onkeydown=event=>{
    if (event.isComposing || event.keyCode===229) return
    if (event.key==='Escape') {
      event.preventDefault()
      dialog.close()
    }
    if (event.target!==input && !hits.contains(event.target)) return
    if (['ArrowDown','ArrowUp'].includes(event.key)) {
      event.preventDefault()
      const current=event.target.closest('.search-hit') || selected
      select([...hits.children].indexOf(current)+(event.key==='ArrowUp'?-1:1))
      input.focus({preventScroll:true})
    } else if (event.key==='Enter' && event.target===input) {
      event.preventDefault()
      if (selected) selected.click()
      else if (!task) run()
    }
  }
  find('.icon-btn').onclick=()=>dialog.close()
  dialog.onclose=()=>{if (!dialog.open) reset()}
  return ()=>{
    if (dialog.open || document.querySelector('dialog[open]')) return
    source=root()
    if (!source || lastSource!==source) scope.value=source?'all':'tabs'
    lastSource=source
    scope.disabled=!source
    reset()
    dialog.showModal()
    input.select()
    if (input.value) run()
  }
}
