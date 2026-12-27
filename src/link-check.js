import {documentLinks} from './asset-references.js'
import {headingLookup} from './links.js'
import {linkTarget} from './workspace-state.js'
import {walkWorkspace} from './workspace-scan.js'
import {issueList} from './move-dialog.js'
import {escapeHtml as esc} from './markdown.js'

// Diagnose only authorized local destinations. Reading a file for the check
// must not create a tab, recent entry, or native document write grant.
export async function checkLinks({root,current,entries,read,buffers=[],key,analyze,progress,
  stopped=()=>false,limit=50000}) {
  const known=new Map(),pending=[]
  const edits=new Map(buffers.filter(b=>b.relative).map(b=>[key(b.relative),b.doc]))
  async function inspect(item) {
    const id=key(item.relative)
    known.set(id,null)
    const doc=item.doc || edits.get(id)
    const text=doc?doc.text:await read(item)
    if (stopped()) return
    const preview={}
    const headings=headingLookup(analyze(text,preview).headings)
    const special=new Set()
    for (const note of preview.notes?.values() || []) if (note.number) {
      special.add('fn-'+note.number)
      for (let n=1;n<=note.count;n++) special.add('fnref-'+note.number+'-'+n)
    }
    known.set(id,anchor=>special.has(anchor) || !!headings(anchor))
    let line=1,start=0,end=text.indexOf('\n')
    for (const link of documentLinks(text)) {
      while (end>=0 && end<link.from) {
        start=end+1
        line++
        end=text.indexOf('\n',start)
      }
      pending.push({item,line,column:link.from-start+1,length:link.url.length,query:link.url,
        relative:link.relative,anchor:link.anchor})
    }
  }
  const stats=root?await walkWorkspace({root,entries,visit:inspect,limit,stopped,progress}):
    {count:1,files:1,limited:false,stopped:false,errors:[]}
  if (!root) await inspect({relative:current.name,doc:current})
  const issues=[]
  if (!stats.stopped) for(const link of pending) {
    let target=link.item.relative
    const issue=(kind,reason)=>issues.push({...link,kind,reason})
    if (link.relative) {
      try {target=linkTarget(target,link.relative)}
      catch {issue('unchecked','超出当前文件夹或路径不可用');continue}
      if (!root && key(target)!==key(link.item.relative)) {
        issue('unchecked','打开包含两篇文稿的文件夹后可检查')
        continue
      }
    }
    const dest=known.get(key(target))
    if (dest===undefined) {
      if (stats.limited || stats.errors.some(e=>target.startsWith(e.path+'/')))
        issue('unchecked','目标不在已检查范围内')
      else issue('file','找不到文档')
    } else if (!dest) issue('unchecked','目标文件未能读取')
    else if (link.anchor && !dest(link.anchor)) issue('heading','找不到章节')
  }
  return {...stats,issues,links:pending.length}
}

export async function linkCheckDialog(options,modal,open) {
  const title=options.root?'检查「'+esc(options.root.name)+'」内的文档及章节链接':'仅检查当前文稿。打开文件夹后可检查跨文档链接。'
  const pending=modal('检查文档链接','<div id="link-check"><p>'+title+'</p><strong role="status">正在检查…</strong>'+
    '<select aria-label="问题类型" hidden><option value="">全部问题</option><option value="file">找不到文档</option>'+
    '<option value="heading">找不到章节</option><option value="unchecked">未能核实</option></select>'+
    '<div class="issue-rows"></div><div class="reference-pages"></div><div class="scan-failures"></div>'+
    '<small>只读检查，点击结果可定位链接原文。网络链接及图片不在检查范围内。</small>'+
    '<footer><button class="secondary" type="submit">停止检查</button></footer></div>')
  const panel=document.querySelector('#link-check')
  const status=panel.querySelector('strong'),filter=panel.querySelector('select')
  const rows=panel.querySelector('.issue-rows'),nav=panel.querySelector('.reference-pages')
  const stopped=()=>!panel.isConnected || !panel.closest('dialog[open]')
  let hit
  async function run() {
    const result=await checkLinks({...options,stopped,progress:s=>{status.textContent='已检查 '+s.files+' 篇文稿…'}})
    if (stopped()) return
    const {files,links,issues,errors,limited}=result
    const skipped=issues.filter(i=>i.kind==='unchecked').length
    status.textContent=files+' 篇文稿 · '+links+' 处链接 · '+(issues.length-skipped)+' 处失效'+
      (skipped?' · '+skipped+' 处未核实':'')+(limited?' · 达到 50,000 个条目上限':'')
    panel.querySelector('.scan-failures').innerHTML=issueList(errors)
    filter.hidden=!issues.length
    function page(first) {
      const entries=issues.filter(i=>!filter.value || filter.value===i.kind)
      rows.replaceChildren()
      nav.replaceChildren()
      for (const item of entries.slice(first,first+50)) {
        const btn=document.createElement('button')
        btn.type='button'
        btn.innerHTML='<b>'+esc(item.item.relative)+' · 第 '+item.line+' 行</b><span>'+item.reason+' · '+esc(item.query)+'</span>'
        btn.onclick=()=>{hit=item;panel.closest('dialog').close()}
        rows.append(btn)
      }
      if (!entries.length) rows.textContent=filter.value?'没有此类问题':(errors.length || limited?'已检查部分没有发现失效链接':'未发现失效链接')
      for(const [offset,name] of [[first-50,'上一页'],[first+50,'下一页']]) {
        if (offset<0 || offset>=entries.length) continue
        const button=document.createElement('button')
        button.type='button'
        button.textContent=name
        button.onclick=()=>page(offset)
        nav.append(button)
      }
      rows.scrollTop=0
    }
    filter.onchange=()=>page(0)
    page(0)
    panel.querySelector('footer button').textContent='关闭'
  }
  run().catch(err=>{
    if (!stopped()) {
      status.textContent=err.message || '检查失败'
      panel.querySelector('footer button').textContent='关闭'
    }
  })
  await pending
  if (hit) await open(options.root,hit)
}
