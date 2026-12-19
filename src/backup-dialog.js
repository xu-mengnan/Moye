import {$,modal,toast} from './ui.js'
import {backupCandidates,decodeBackup,encodeBackup,restoredDrafts} from './backup.js'
import {desktop,native} from './native.js'
import {download} from './files.js'

export async function backupDialog(store) {
  const drafts=backupCandidates(store.docs)
  const pending=modal('草稿备份与恢复',
    '<div id="backup"><div class="modes" role="group" aria-label="备份操作">'+
    '<button type="button" id="backup-export">备份草稿</button>'+
    '<button type="button" id="backup-import">从备份恢复</button></div>'+
    '<div id="backup-open"><input type="file" accept=".json" hidden>'+
    '<button type="button" class="secondary">选择备份文件…</button><span></span></div>'+
    '<div id="backup-selection"><label><input type="checkbox">全选</label><span role="status"></span></div>'+
    '<div id="backup-list"></div><p id="backup-message" role="status"></p>'+
    '<small class="option-help"></small></div>','备份所选')
  const out=$('#backup-export'),upload=$('#backup-import'),open=$('#backup-open'),file=$('#backup-open input')
  const selection=$('#backup-selection'),all=$('#backup-selection input'),list=$('#backup-list')
  const message=$('#backup-message'),confirm=$('#dialog .primary')
  let restoring=false,loaded=[],chosen=[],request=0,encoded
  const skipped=new WeakSet()
  const selected=()=>(restoring?loaded:drafts).filter((_,i)=>chosen[i]?.checked)
  function count() {
    const items=restoring?loaded:drafts
    chosen.forEach((box,i)=>box.checked?skipped.delete(items[i]):skipped.add(items[i]))
    const n=selected().length
    if (chosen.length) message.hidden=true
    all.checked=n>0 && n===chosen.length
    all.indeterminate=n>0 && n<chosen.length
    $('#backup-selection span').textContent='已选 '+n+' / '+chosen.length+' 篇'
    confirm.disabled=!n
  }
  function display(items,hint) {
    chosen=[]
    selection.hidden=list.hidden=!items.length
    message.hidden=!!items.length
    message.textContent=hint || ''
    list.replaceChildren()
    list.scrollTop=0
    for (const doc of items) {
      const label=document.createElement('label'),box=document.createElement('input')
      const body=document.createElement('span'),name=document.createElement('strong')
      const preview=document.createElement('span'),date=document.createElement('time')
      box.type='checkbox'
      box.checked=!skipped.has(doc)
      box.onchange=count
      name.textContent=doc.name
      const location=doc.path || doc.relativePath
      const snippet=doc.text.slice(0,150).replace(/\s+/g,' ').trim() || (doc.text?'（空白）':'（空文档）')
      preview.textContent=location || snippet
      label.title=location?location+'\n'+snippet:snippet
      date.textContent=new Date(doc.edited).toLocaleDateString('zh-CN')
      body.append(name,preview)
      label.append(box,body,date)
      list.append(label)
      chosen.push(box)
    }
    count()
  }
  function change(importing) {
    request++
    restoring=importing
    upload.setAttribute('aria-pressed',importing)
    out.setAttribute('aria-pressed',!importing)
    open.hidden=!importing
    confirm.textContent=importing?'恢复所选':'备份所选'
    $('#backup small').textContent=importing?
      '恢复为独立草稿。同名时自动改名，原稿和磁盘文件保持不变。':
      '包括本地草稿和未写入文件的修改。备份为明文，含正文和嵌入图，不含外部图片、历史版本和文件授权。每份最多 1,000 篇、64 MiB。'
    display(importing?loaded:drafts,importing?'请选择墨页导出的 .moye.json 文件。':'目前没有需要备份的草稿。')
  }
  all.onchange=()=>{for (const box of chosen) box.checked=all.checked;count()}
  upload.onclick=()=>{if (!restoring) change(true)}
  out.onclick=()=>{if (restoring) change(false)}
  // Keep the selection intact when the user needs to split a large backup.
  confirm.form.addEventListener('submit',event=>{
    if (restoring) return
    try {encoded=encodeBackup(selected())}
    catch (err) {
      event.preventDefault()
      event.stopImmediatePropagation()
      message.textContent=err.message
      message.hidden=false
    }
  },true)
  $('#backup-open button').onclick=()=>file.click()
  file.onchange=async()=>{
    const input=file.files[0]
    if (!input) return
    file.value=''
    const seq=++request
    $('#backup-open span').textContent=input.name
    loaded=[]
    display([],'正在读取…')
    try {
      const rows=await decodeBackup(input)
      if (request!==seq || !file.isConnected) return
      loaded=rows
      display(loaded)
    } catch (err) {
      if (request===seq && file.isConnected) display([],err.message)
    }
  }
  change(!drafts.length)
  if (!await pending) return
  const rows=selected()
  if (!rows.length) return
  if (restoring) {
    try {
      const restored=await store.restore(restoredDrafts(rows,store.docs))
      toast('已恢复 '+restored.length+' 篇独立草稿，可在最近文档中查看')
      return restored[0]
    } catch {throw Error('无法写入本地草稿，请检查可用空间或分批恢复。原稿未修改')}
  }
  const time=new Date()
  const stamp=new Date(time-time.getTimezoneOffset()*60000).toISOString().slice(0,19).replace(/[-:]/g,'').replace('T','-')
  const name='墨页草稿-'+stamp+'.moye.json'
  if (desktop) {
    const path=await native('export_backup',{name,text:encoded})
    if (path) toast('已备份 '+rows.length+' 篇草稿到 '+path)
  } else {
    download(name,encoded,'application/json')
    toast('已请求下载 '+rows.length+' 篇草稿的备份，请查看下载目录')
  }
}
