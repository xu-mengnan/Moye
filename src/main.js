import { $, $$, initUI, toast, error, modal, keyHelp, settingsForm, mod } from './ui.js'
import { popup, closeMenu } from './menu.js'
import { icon } from './icons.js'
import { createEditor } from './editor.js'
import { draft, library, preferences, remember } from './library.js'
import { markdownTools, fileName, coverURI, escapeHtml as esc, imageData, webImage } from './markdown.js'
import { openFiles, importFile, saveFile, exportPage, photoData, mountain, portable } from './files.js'
import { desktop, native, parseNative, pathKey, pendingEdits, documentImages, recentDocuments } from './native.js'
import { versionArchive, needsSave } from './history.js'
import { chooseRevision } from './history-dialog.js'
import { backupDialog } from './backup-dialog.js'
import { insertPhoto, saveWithAssets, retryImages, confirmImages } from './assets.js'
import { applyReferences } from './asset-moves.js'
import { issueList } from './move-dialog.js'
import { places } from './places.js'
import { parseLocalLink, findHeading, siblingPath } from './links.js'
import { captureView, storeView, readView, restoreSelection, forgetView } from './view-state.js'
import { trackExternal } from './external.js'
import { autoSave,writeBack } from './autosave.js'
import { EditorView } from '@codemirror/view'
import { createWorkspace } from './workspace.js'
import { bindCopy } from './syntax.js'
import { relocationPlan } from './relocation.js'
import { bindReaderFolding, revealInReader, foldReader, readerIndex } from './folding.js'
import { createOutline } from './outline.js'
import { exportPDF } from './pdf/dialog.js'
import { bundleDialog } from './bundle-dialog.js'
import { localImages } from './local-images.js'

const app = $('#app'), reader = $('#reader'), article = $('#reader article')
const revealTitle=/Mac/.test(navigator.platform)?'在访达中显示':'在资源管理器中显示'
const reading=readerIndex(reader,article,()=>headings)
const narrow = matchMedia('(max-width:900px)')
const archive=versionArchive()
const checkpoints=new Map()
let workspace,external,viewTimer,outline,locations
const prefs = {images:'folder', history:true, autosave:false, font:'sans',width:'792',zoom:100,remote:false,dark:false, ...preferences('settings',{})}
function imageSrc(url) {
  if (url === coverURI) return mountain
  if (imageData.test(url)) return url
  if (/^https?:/i.test(url)) return prefs.remote ? webImage(url) : ''
  return current?.images?.resolve(url) || ''
}
const {render,analyze} = markdownTools(imageSrc)
let store, docs, current, editor, mode = 'live', lastMode = 'live'
let headings=[], analysisTimer, selectedDoc, rendering = 0
let printing=false, exporting=false, closing=false, backingUp=false, ready=false, opening=Promise.resolve(), lastCaption=''
const autosave=autoSave({
  enabled:()=>prefs.autosave===true,
  blocked:doc=>closing || backingUp || workspace.busy() || document.querySelector('dialog[open]') ||
    (doc===current && editor.view.composing) || store.state(doc)==='saving' || docs.some(d=>d.writing),
  write:snapshot=>writeBack(snapshot,portable),
  async committed(doc) {
    locations.written(doc)
    external.reset(doc)
    await store.flush(doc)
    if (doc!==current) list()
  },
  failed(doc,reason) {
    toast(doc.name+' 自动保存暂停 · '+reason+'，请检查后手动保存')
    external.check(doc,true).catch(error)
  },
  status:doc=>{if (doc===current) updateStatus()}
})

function appearance() {
  const root = document.documentElement
  root.classList.toggle('dark',prefs.dark)
  root.style.setProperty('--size',16*prefs.zoom/100+'px')
  root.style.setProperty('--width',prefs.width+'px')
  root.style.setProperty('--body',prefs.font==='serif' ? 'var(--serif)' : 'var(--sans)')
  $('#zoom').textContent = prefs.zoom+'%'
  const theme = $('aside [data-action=theme]')
  theme.innerHTML = icon(prefs.dark?'sun':'moon')
  theme.title = prefs.dark ? '切换浅色模式' : '切换深色模式'
  theme.setAttribute('aria-label',theme.title)
  remember('settings',prefs)
  editor?.view.requestMeasure()
}

function updateStatus() {
  if (!current || !store) return
  const state = store.state(current)
  const failed = state === 'error'
  const el = $('.save-state')
  const onDisk = (current.path || current.handle) && current.disk===current.text
  const modified = needsSave(current)
  const outside=current.external && (current.external.error?'文件不可用':'外部已修改')
  const auto=autosave.state(current)
  const [note,brief,hint] = failed ? ['草稿保存失败','失败','请立即保存到文件'] :
    outside ? [outside,'待检查','选择「工具 → 检查外部修改」'] :
    auto || (onDisk ? ['已保存到文件','已保存',current.path || '当前内容已写入磁盘'] :
      state==='saving' ? ['暂存中…','暂存中','正在保存本地草稿'] :
      current.path || current.handle ? ['未写入文件','未保存','请手动保存到文件'] :
      ['仅本地草稿','草稿','本地草稿仅供恢复，点击保存写入文件'])
  el.innerHTML = icon(failed?'close':auto || state==='saving'?'clock':'ok') + note
  el.setAttribute('aria-label',note)
  el.dataset.brief=brief
  el.title=hint
  el.classList.toggle('warn',failed || modified || !!outside)
  if (failed) toast('无法保存本地草稿，请立即保存到文件')
  const title = (modified ? '● ' : '') + current.name + ' · 墨页'
  if (lastCaption!==title) {
    document.title=lastCaption=title
    if (desktop) native('caption',{title}).catch(error)
  }
  $('#doclist .active')?.classList.toggle('modified',modified)
  workspace?.status()
}

function list() {
  const q = $('#filter').value.trim().toLowerCase()
  const rows=docs.map((d,i)=>({d,i,pinned:locations.pinned(d)}))
  rows.sort((a,b)=>Number(b.pinned)-Number(a.pinned))
  $('#doclist').innerHTML = rows.map(({d,i,pinned}) => {
    if (q && !(d.path || d.relativePath || d.name).toLowerCase().includes(q)) return ''
    const name = esc(d.name)
    const path=d.path || d.relativePath
    const dir = path ? '<small>'+esc(path.split(/[\\/]/).slice(0,-1).filter(Boolean).slice(-2).reverse().join('  ·  '))+'</small>' : ''
    return '<div class="row'+(d===current?' active':'')+(path?' local':'')+(needsSave(d)?' modified':'')+'"><button data-action="switch" data-i="'+i+'" title="'+esc(path||d.name)+'">'+
      icon(pinned?'pin':'file')+'<span>'+name+dir+'</span></button><button data-i="'+i+'" class="icon-btn" title="文档选项" aria-label="'+name+' 的选项" data-action="docmenu">'+icon('more')+'</button></div>'
  }).join('') || '<p class="empty">没有匹配的文档</p>'
  $('#filename').innerHTML = '<span>'+esc(current.name)+'</span>'+icon('down')
  $('#filename').title=current.path || '重命名草稿'
  updateStatus()
  workspace?.sync()
}

function position() {
  if (!editor) return
  scheduleView()
  const {line,col,length,heading,undo,redo} = editor.info()
  $('#position').textContent = length ? '已选 '+length+' 个字符' : '行 '+line+'，列 '+col
  $('#heading span').textContent = heading ? '标题 '+heading : '正文'
  $('#toolbar [data-action=undo]').disabled = !undo
  $('#toolbar [data-action=redo]').disabled = !redo
  if (mode!=='read') highlight(line)
}
function highlight(line) {
  outline?.highlight(line)
}

function refresh() {
  clearTimeout(analysisTimer)
  const preview = {}
  const info = analyze(current.text,preview)
  editor?.setPreview(preview,info.headings)
  $('#count').textContent = info.count.toLocaleString('zh-CN')+' 字'
  $('#time').innerHTML = icon('clock')+'约 '+Math.ceil(info.count/400)+' 分钟阅读'
  const changed=JSON.stringify(headings)!==JSON.stringify(info.headings)
  if (changed) {
    headings = info.headings
    reading.invalidate()
  }
  outline.update(headings,preview.sections,changed)
  position()
}
function checkpoint(doc,text,reason) {
  if (!prefs.history) return
  return archive.add(doc,text,reason).catch(()=>toast('无法写入本地历史版本，请保留文件备份'))
}
function finishCheckpoint(doc) {
  if (!checkpoints.has(doc)) return
  clearTimeout(checkpoints.get(doc))
  checkpoints.delete(doc)
  return checkpoint(doc,doc.text,'自动记录')
}
function changed(text,update) {
  const auto=update.transactions.some(t=>t.isUserEvent('moye.rewrite'))
  if (update.transactions.some(t=>t.isUserEvent('moye.reset'))) locations.clear(current)
  else locations.changed(current,update.changes,update.state.doc,auto?null:update.state.selection.main.head)
  if (prefs.history && !checkpoints.has(current)) {
    const doc=current
    if (doc.text) checkpoint(doc,doc.text,'编辑前')
    checkpoints.set(doc,setTimeout(()=>finishCheckpoint(doc),60000))
  }
  if (!current.path && !current.handle) current.changedDraft=true
  current.text = text
  current.closedBlocks?.clear()
  autosave.schedule(current)
  store.schedule(current)
  clearTimeout(analysisTimer)
  analysisTimer = setTimeout(refresh,text.length > 150000 ? 430 : 130)
}

function setMode(next, changedDoc=false) {
  if (!changedDoc && next===mode) return
  const old = mode, scroller = editor.view.scrollDOM
  const prev = old==='read' ? reader : scroller
  const ratio = prev.scrollTop/Math.max(1,prev.scrollHeight-prev.clientHeight)
  if (!changedDoc) {
    if (old==='read') current.readTop=reader.scrollTop
    else current.top=scroller.scrollTop
  }
  mode = next
  if (next!=='read') lastMode = next
  app.dataset.mode = mode
  for (const b of $$('.topbar .modes button')) b.setAttribute('aria-pressed',b.dataset.action===mode)
  $('#editor').hidden = mode==='read'
  reader.hidden = mode!=='read'
  if (mode==='read') {
    editor.view.contentDOM.blur()
    article.innerHTML = render(current.text)
  } else {
    article.replaceChildren()
    if (!changedDoc) editor.setStyle(next)
    editor.view.requestMeasure()
  }
  const token = ++rendering
  if (!changedDoc || mode==='read') {
    const el = mode==='read' ? reader : scroller
    const restore = () => {
      if (token !== rendering) return
      el.scrollTop = changedDoc ? current.readTop || 0 : ratio*(el.scrollHeight-el.clientHeight)
    }
    restore()
    requestAnimationFrame(restore)
  }
  refresh()
}
function redrawImages() {
  if (mode==='read') article.innerHTML = render(current.text)
  else if (mode==='live') {
    const scroll = editor.view.scrollDOM.scrollTop
    editor.setStyle('source')
    editor.setStyle(mode)
    editor.view.scrollDOM.scrollTop = scroll
  }
}
function closeTable() {
  document.querySelector('#table-editor[open]')?.close()
}
function persistView() {
  clearTimeout(viewTimer)
  locations?.flush()
  if (current) storeView(current,editor.view,reader,mode)
}
function scheduleView() {
  clearTimeout(viewTimer)
  viewTimer=setTimeout(persistView,300)
}
function restoreScroll(data) {
  const token=++rendering
  const el=mode==='read'?reader:editor.view.scrollDOM
  const top=(mode==='read'?data.readTop:data.top) || 0
  const restore=()=>{if (token===rendering) el.scrollTop=top}
  restore()
  requestAnimationFrame(()=>{restore();requestAnimationFrame(restore)})
}
function show(doc, focus=false) {
  closeMenu()
  if (doc!==current) {
    closeTable()
    if (current) {
      finishCheckpoint(current)
      persistView()
      editor.saveView(current)
      store.flushAll()
    }
    const saved=!doc.state && readView(doc)
    if (!current && ['source','live','read'].includes(saved?.mode)) mode=saved.mode
    current = doc
    locations.touch(doc)
    remember('active',current.id)
    editor.load(doc,mode)
    setMode(mode,true)
    if (saved) restoreSelection(editor.view,saved,true)
    restoreScroll(doc)
    external?.paint()
    external?.poll()
  }
  list()
  $('#doclist .active')?.scrollIntoView({block:'nearest'})
  if (narrow.matches) app.classList.add('no-side')
  if (focus) editor.view.focus()
}
function create(doc,focus=false) {
  docs.unshift(doc)
  $('#filter').value = ''
  $('#filter').hidden = true
  toggleSection('files',true)
  if (focus && mode==='read') setMode(lastMode)
  show(doc,focus)
  store.schedule(doc)
}

function attach(doc) {
  doc.images?.dispose()
  doc.images=documentImages(doc.path || doc.imageBase,()=>{
    if (current===doc) redrawImages()
  })
}
function detach(doc) {
  autosave.cancel(doc)
  external?.reset(doc)
  doc.changedDraft=true
  doc.imageBase=doc.path
  doc.path=doc.version=doc.disk=doc.handle=null
  locations.written(doc)
  doc.name=doc.name.replace(/(\.[^.]+)$/,'（恢复副本）$1')
  store.schedule(doc)
}
function rewriteBuffer(doc,changes,text) {
  if (changes.length) {
    if (doc===current) editor.view.dispatch({changes,userEvent:'moye.rewrite'})
    else {
      if (doc.state) {
        const tr=doc.state.update({changes})
        doc.state=tr.state
        locations.changed(doc,tr.changes,tr.state.doc,null)
      } else locations.clear(doc)
      doc.text=text
    }
  }
  locations.written(doc)
}
async function moved(from,to,directory,review) {
  const plan=relocationPlan(docs,from,to,directory)
  let repaint=plan.moved.some(item=>item.doc===current)
  const writes=[]
  for (const doc of plan.displaced) {
    if (doc.loaded || pendingEdits(doc)) {
      detach(doc)
      writes.push(store.flush(doc))
    } else {
      doc.images?.dispose()
      locations.remove(doc)
      docs.splice(docs.indexOf(doc),1)
      writes.push(store.flush(doc,true))
    }
  }
  for (const {doc,changes} of plan.moved) {
    if (needsSave(doc)) autosave.pause(doc,'文件已移动，请确认新位置')
    Object.assign(doc,changes)
    external.reset(doc)
    if (doc.loaded || doc.images) attach(doc)
    writes.push(store.flush(doc))
  }
  const updates=await applyReferences(review,{docs,from,to,apply(doc,changes,text,dirty){
    if (dirty) autosave.pause(doc,'已调整引用，请检查修改')
    external.reset(doc)
    rewriteBuffer(doc,changes,text)
    if (doc===current) repaint=true
    writes.push(store.flush(doc))
  }}).catch(error)
  list()
  if (repaint) redrawImages()
  if (updates?.failures.length) {
    await modal('部分引用未更新','<p>文件位置已经变更。已更新 '+updates.savedCount+' 篇文稿，以下内容请手动核对。</p>'+
      issueList(updates.failures),'知道了')
  } else if (updates?.savedCount) toast('已更新 '+updates.savedCount+' 篇文稿的引用')
  else if (review.stats.limited || review.stats.errors.length) toast('文件位置已变更，请核对未检查的引用')
  if ((await Promise.all(writes)).includes(false))
    toast('文件已经移动，但本地草稿记录更新失败，请将修改保存到文件')
  else if (plan.displaced.some(doc=>doc.changedDraft))
    toast('新位置曾有其他文稿，旧内容已保留为恢复副本')
}
async function activate(doc) {
  if (!doc) return false
  if (!doc.path) {
    if (doc.imageBase && !doc.images) attach(doc)
    show(doc)
    return true
  }
  return loadNative(doc.path)
}
async function loadNative(path) {
  const match=p=>docs.find(d=>d.path && pathKey(d.path)===pathKey(p))
  let doc=match(path)
  if (doc?.loaded) {
    show(doc)
    external?.poll()
    return true
  }
  try {
    const data=parseNative(await native('read_doc',{path}))
    doc=match(data.path) || doc
    if (doc && pendingEdits(doc)) {
      if (doc.loaded) {show(doc);return true}
      if (doc.version===data.version) data.text=doc.text
      else if (doc.text!==data.text) {
        detach(doc)
        doc=null
        toast('原文件已更改，未保存的内容已保留为恢复副本')
      }
    }
    if (doc?.loaded && doc.version===data.version) {
      show(doc)
      return true
    }
    if (doc===current && doc) {persistView();current=null}
    doc ||= draft(data.name)
    // An external replacement can have exactly the old file's length.
    // Never revive its old edit offsets when we save this new version.
    if (doc.version && doc.version!==data.version) locations.clear(doc)
    Object.assign(doc,data,{state:null,top:0,readTop:0})
    attach(doc)
    if (docs.includes(doc)) docs.splice(docs.indexOf(doc),1)
    create(doc)
    return true
  } catch (err) {
    if (doc && pendingEdits(doc)) {
      detach(doc)
      show(doc)
      toast('原文件不可用，修改已保留为恢复副本')
    } else {
      if (!current) {
        const first=docs.find(d=>!d.path)
        if (first) show(first)
        else fresh()
      }
      toast(path+' · '+err.message)
    }
    return false
  }
}
function queueOpen(paths) {
  opening=opening.then(async()=>{
    for (const path of paths) await loadNative(path)
  }).catch(error)
  return opening
}

async function requestClose() {
  if (closing || !ready) return
  persistView()
  if (workspace?.busy()) return toast('正在整理文件，请稍后再退出')
  closeTable()
  if ($('#dialog').open) {$('#dialog').close();return}
  if (exporting) return toast('正在导出文件，请稍候再退出')
  if (backingUp) return toast('请等待草稿操作完成')
  if (document.querySelector('dialog[open]')) {document.querySelector('dialog[open]').close();return}
  if (docs.some(d=>d.writing)) return toast('正在保存，请稍候再退出')
  closing=true
  try {
    const dirty=docs.filter(needsSave)
    if (dirty.length) {
      const choice=await modal('退出前保存修改？',
        '<p>'+dirty.map(d=>esc(d.name)).join('、')+'</p><p>新稿将先选择保存位置。仅保留草稿时，内容只在本机应用内可用。</p>'+
        '<button class="secondary" value="keep" type="submit">仅保留本地草稿</button>','保存并退出')
      if (!choice) return
      if (choice.choice!=='keep') {
        for (const d of dirty) {
          if (d.path && !d.loaded && !await activate(d)) return
          if (needsSave(d) && !await save(false,d)) return
        }
        if (docs.some(needsSave)) return toast('仍有未保存的修改')
      }
    }
    await Promise.all([...checkpoints.keys()].map(finishCheckpoint))
    await store.flushAll()
    if (store.atRisk()) {
      if (!await modal('仍有草稿未写入','<p>退出可能丢失尚未保存的内容。</p>','仍然退出',true)) return
    }
    await native('quit')
  } finally { closing=false }
}

if (desktop) {
  window.addEventListener('moye-photos',async()=>{
    closeTable()
    const doc=current
    for (;;) {
      let next
      try {next=await native('dropped_photo')} catch (err) {error(err);return}
      if (!next || !doc || current!==doc || $('#dialog').open) return
      const [name,data]=next
      if (mode==='read') setMode(lastMode)
      await placePhoto(doc,'!['+name.replace(/\.[^.]+$/,'').replace(/[\[\]\\\r\n]/g,'')+']('+data+')')
    }
  })
  window.addEventListener('moye-open',()=>{
    if (ready) native('drain_paths').then(queueOpen).catch(error)
  })
  window.addEventListener('moye-close',()=>requestClose().catch(error))
  window.open=url=>{native('open_link',{url:String(url)}).catch(error);return null}
  document.addEventListener('click',event=>{
    const a=event.target.closest('a[target="_blank"]')
    if (a) {event.preventDefault();window.open(a.href)}
  })
}
function fresh() {
  let n = 1
  while (docs.some(d => d.name === '未命名 '+n+'.md')) n++
  create(draft('未命名 '+n+'.md'),true)
}
function toggleSection(id,force) {
  const group = $('#'+id)
  const open = force ?? group.classList.contains('collapsed')
  group.classList.toggle('collapsed',!open)
  group.querySelector('button').setAttribute('aria-expanded',open)
}

function jump(line) {
  rendering++
  if (mode==='read') {
    const h = headings.find(h=>h.line===line)
    if (h) revealInReader(article,document.getElementById('section-'+h.id))?.scrollIntoView({block:'start'})
    if (line===1) reader.scrollTop=0
  } else editor.jump(line)
  highlight(line)
  if (narrow.matches) app.classList.add('no-side')
}

const backward=[],forward=[]
function locationNow() {
  return {doc:current,...captureView(current,editor.view,reader,mode)}
}
function updateTravel() {
  $('#travel').hidden=!(backward.length || forward.length)
  $('[data-action=back]').disabled=!backward.length
  $('[data-action=forward]').disabled=!forward.length
}
function recordLocation(place=locationNow()) {
  backward.push(place)
  if (backward.length>100) backward.shift()
  forward.length=0
  updateTravel()
}
async function travel(back) {
  const stack=back?backward:forward, here=locationNow()
  const destination=back?forward:backward
  while (stack.length) {
    const target=stack.pop()
    if (!docs.includes(target.doc) || !await activate(target.doc)) continue
    destination.push(here)
    setMode(target.mode)
    restoreSelection(editor.view,target)
    restoreScroll(target)
    break
  }
  updateTravel()
}

async function jumpEdit(place) {
  if (!place) return toast('还没有最近编辑的位置')
  const {doc,edit}=place,here=locationNow()
  if (!docs.includes(doc) || !await activate(doc)) return
  if (current!==doc || !locations.valid(doc,edit) || edit.offset>editor.view.state.doc.length)
    return toast('文稿已变化，原编辑位置已失效')
  recordLocation(here)
  if (mode==='read') setMode(lastMode)
  rendering++
  const {view}=editor
  view.dispatch({selection:{anchor:edit.offset},effects:EditorView.scrollIntoView(edit.offset,{y:'center'})})
  view.focus()
}
function lastEdit() {
  const history=locations.history()
  const first=history[0],selection=editor.view.state.selection.main
  const here=mode!=='read' && first?.doc===current && selection.empty && selection.head===first.edit.offset
  return jumpEdit(here && history.length>1?history[1]:first)
}
async function togglePin(doc) {
  if (!doc || !docs.includes(doc)) return
  locations.pin(doc)
  list()
  const pinned=locations.pinned(doc)
  if (pinned) {
    toggleSection('files',true)
    $('#doclist').scrollTop=0
  }
  toast(pinned?'已固定到最近文档顶部':'已取消固定')
  if (!doc.rev && !await store.flush(doc)) toast('本地草稿保存失败，固定状态可能无法恢复')
}

function locate({line,column,length,query}) {
  if (mode==='read') setMode(lastMode)
  const {view}=editor
  const row=line<=view.state.doc.lines && view.state.doc.line(line)
  const anchor=row && row.from+column-1
  if (!row || view.state.sliceDoc(anchor,anchor+length)!==query)
    return toast('文稿已有变化，请重新搜索')
  rendering++
  view.focus()
  view.dispatch({selection:{anchor,head:anchor+length},effects:EditorView.scrollIntoView(anchor,{y:'center'})})
}

async function chooseTarget(path) {
  const name=path.split('/').at(-1)
  if (!await modal('选择链接的目标文档','<p>当前文件夹未授权访问「'+esc(path)+'」。请手动选择「'+esc(name)+'」，或打开包含两篇笔记的文件夹。</p>','选择文件')) return
  if (desktop) {
    const files=await native('open_dialog')
    if (!files.length) return
    const match=files.find(file=>file.split(/[\\/]/).at(-1).toLowerCase()===name.toLowerCase())
    if (!match) throw Error('文件名与链接目标不符')
    if (await loadNative(match)) return current
  } else {
    const picker=document.createElement('input')
    picker.type='file'
    picker.accept=$('#openFile').accept
    const file=await new Promise(resolve=>{
      picker.onchange=()=>resolve(picker.files[0])
      picker.oncancel=()=>resolve()
      picker.click()
    })
    if (!file) return
    if (file.name!==name) throw Error('文件名与链接目标不符')
    await receive(file)
    return current
  }
}

async function openDocumentLink(url) {
  const parsed=parseLocalLink(url)
  if (!parsed) return toast('无效的本地文档链接')
  const {path,anchor}=parsed, here=locationNow()
  if (path) {
    try { await workspace.openRelative(current,path) }
    catch (err) {
      if (err.code!=='WORKSPACE_REQUIRED') throw err
      const sibling=siblingPath(current.path,path)
      const known=sibling && docs.find(d=>pathKey(d.path)===pathKey(sibling))
      if (known ? !await activate(known) : !await chooseTarget(path)) return
    }
  }
  refresh()
  const heading=anchor && findHeading(headings,anchor)
  const element=mode==='read' && anchor && document.getElementById(anchor)
  if (anchor && !heading && (!element || !article.contains(element))) {
    if (path) recordLocation(here)
    return toast('没有找到章节「'+anchor+'」')
  }
  recordLocation(here)
  if (element && article.contains(element)) {
    rendering++
    revealInReader(article,element)?.scrollIntoView()
  } else jump(heading?.line || 1)
}

async function rename(doc) {
  if (doc.writing) return toast('请等待文件保存完成')
  if (doc.path) {
    const result=await modal('文档位置','<p>'+esc(doc.path)+'</p><small>另存后会切换到新文件，原文件保留。</small>','另存为…')
    if (result && await activate(doc)) return save(true,current)
    return
  }
  const result = await modal('重命名草稿','<label>文档名称<input autofocus name="name" required maxlength="180" value="'+
    esc(doc.name.replace(/\.md$/i,''))+'"></label>'+(doc.handle?'<small>重命名只影响草稿。下次保存时会选择新位置，原文件保留。</small>':''),'确定')
  if (!result?.name.trim()) return
  const name = fileName(result.name)
  if (doc.name!==name) {
    doc.name = name
    autosave.cancel(doc)
    doc.handle = null
    doc.changedDraft=true
    store.schedule(doc)
    list()
  }
}
async function removeDoc(doc) {
  if (doc.writing) return toast('请等待文件保存完成')
  const verb=doc.path?'移除最近记录':'移除草稿'
  if (!await modal(verb,'<p>确定移除「'+esc(doc.name)+'」吗？尚未保存到文件的修改会丢失。本条记录的历史版本将清除，磁盘上的文件会保留。</p>',verb,true)) return
  autosave.cancel(doc)
  if (!await store.flush(doc,true)) return toast('移除失败，请确认草稿未在其他窗口中修改')
  forgetView(doc.id)
  locations.remove(doc)
  if (doc.path) await native('forget',{path:doc.path})
  clearTimeout(checkpoints.get(doc))
  checkpoints.delete(doc)
  await archive.clear(doc.id).catch(()=>toast('未能清除本地历史，请检查浏览器存储'))
  doc.images?.dispose()
  docs.splice(docs.indexOf(doc),1)
  for (const stack of [backward,forward]) {
    for (let i=stack.length-1;i>=0;i--) if (stack[i].doc===doc) stack.splice(i,1)
  }
  updateTravel()
  if (doc===current) {
    current = null
    if (docs.length) await activate(docs[0])
    else fresh()
  } else list()
}

async function receive(file,handle,relativePath) {
  const doc = await importFile(file,handle)
  doc.relativePath=relativePath
  for (const other of docs) {
    if (handle && other.handle && (handle===other.handle || await handle.isSameEntry?.(other.handle))) {
      if (relativePath) other.relativePath=relativePath
      show(other)
      await external.poll()
      return
    }
    if (relativePath && other.relativePath!==relativePath) continue
    if (!other.handle && other.name===doc.name && other.text===doc.text) {
      Object.assign(other,{handle,stamp:doc.stamp,bytes:doc.bytes,disk:doc.disk,raw:doc.raw,eol:doc.eol,bom:doc.bom})
      show(other)
      return
    }
  }
  create(doc)
  if (!handle) toast('已导入草稿，保存时将选择位置或下载副本')
}
async function applyExternal(doc,data,text) {
  const before=doc.text
  if (doc!==current) show(doc)
  if (before!==text && needsSave(doc)) {
    const copy=draft(doc.name.replace(/(\.[^.]+)$/,'（合并前）$1'),before)
    copy.imageBase=doc.path
    copy.photoRefs=doc.photoRefs
    copy.changedDraft=true
    if (!await store.flush(copy)) throw Error('无法保存合并前草稿，已停止合并')
    docs.unshift(copy)
    if (doc!==current || before!==doc.text) throw Error('编辑内容已变化，请重新对比')
  }
  const {text:disk,...base}=data
  autosave.pause(doc,'请确认合并结果')
  checkpoint(doc,before,'外部更新前')
  checkpoint(doc,disk,'磁盘版本')
  Object.assign(doc,base,{disk})
  if (doc.path) attach(doc)
  if (before!==text) {
    const caret=Math.min(editor.view.state.selection.main.head,text.length)
    editor.replace(text,caret,caret,0,before.length,'moye.reset')
    refresh()
  }
  if (mode==='read' || doc.path) redrawImages()
  store.schedule(doc)
  list()
  toast(doc.text===disk?'已重新加载磁盘版本':'合并结果已放入编辑区，请检查后保存')
}
async function save(as,doc=current) {
  if (workspace?.busy()) return toast('正在整理文件，请稍后再保存')
  const pending=autosave.pending(doc)
  if (pending) {
    await pending
    if (!as && doc.text===doc.disk) return true
  }
  if (doc.writing) return
  const waiting=autosave.cancel(doc)
  const {id,path,handle}=doc
  let cancelled=false
  doc.writing = true
  const prior=doc.disk, snapshot=doc.text
  try {
    const conflict = () => external.resolve(doc,true)
    if (desktop) {
      const result=await saveWithAssets(doc,as,portable,conflict,prefs.images,native,modal)
      if (!result) {cancelled=as;return false}
      external.reset(doc)
      const old=doc.path
      const same=docs.find(d=>d!==doc && pathKey(d.path)===pathKey(result.path))
      if (same) {
        if (pendingEdits(same)) detach(same)
        else {
          same.images?.dispose()
          await store.flush(same,true)
          locations.remove(same)
          docs.splice(docs.indexOf(same),1)
        }
      }
      const {changes,assetWarning,...written}=result
      Object.assign(doc,written,{imageBase:null,changedDraft:false})
      autosave.manual(doc)
      if (old!==result.path) attach(doc)
      if (changes?.length && doc.text===snapshot) {
        rewriteBuffer(doc,changes,doc.disk)
      } else locations.written(doc)
      if (prior!=null && prior!==doc.disk) checkpoint(doc,prior,'保存前')
      checkpoint(doc,doc.disk,'已保存')
      if (old!==result.path) {
        if (old && !docs.some(d=>d.path===old)) docs.push({...draft(old.split(/[\\/]/).pop()),path:old})
        if (current===doc) redrawImages()
      }
      store.schedule(doc)
      list()
      toast('已保存到 '+result.path+(assetWarning?' · '+assetWarning:''))
      return true
    }
    const result = await saveFile(doc,as,conflict)
    if (result) {
      if (result.saved) {external.reset(doc);autosave.manual(doc)}
      if(result.saved && prior!=null && prior!==doc.disk) checkpoint(doc,prior,'保存前')
      checkpoint(doc,result.saved?doc.disk:doc.text,result.saved?'已保存':'下载副本')
      store.schedule(doc)
      list()
      toast(result.message)
      return result.saved
    }
  } catch (err) {
    cancelled=as && err.name==='AbortError'
    throw err
  } finally {
    doc.writing=false
    // A cancelled Save As interrupted a previously scheduled edit. Never
    // start a new write for a paused draft, or redirect it to a new file.
    const resume=cancelled && waiting && doc.id===id && path===doc.path && handle===doc.handle
    if ((resume || snapshot!==doc.text) && doc.text!==doc.disk) autosave.schedule(doc)
    if (doc===current) updateStatus()
  }
}
async function placePhoto(doc,markdown) {
  const md = desktop ? await insertPhoto(doc,markdown,prefs.images,toast) : markdown
  if(doc===current && mode!=='read') editor.block(md)
}
async function photo(file) {
  if (!file) return
  if (mode==='read') setMode(lastMode)
  const doc = current
  const md = await photoData(file)
  if (doc===current && mode!=='read') await placePhoto(doc,md)
}
async function insertLink() {
  const selection = editor.selected()
  const url = parseLocalLink(selection) ? selection : webImage(selection)
  const data = await modal('插入链接','<label>链接文字<input name="label" value="'+esc(url?'':selection)+'" placeholder="留空则使用网址"></label>'+
    '<label>网址、文档相对路径或文内锚点<input autofocus name="url" required value="'+esc(url)+'" placeholder="./笔记.md#章节"></label>','插入')
  if (!data?.url.trim()) return
  let dest = data.url.trim()
  const local=parseLocalLink(dest)
  if (local) dest=dest.replaceAll('\\','/')
  else {
    if (!/^(?:https?:\/\/|mailto:)/i.test(dest)) {
      if (/^(?:[./\\#]|[\w+-]+:)/.test(dest)) return toast('请选择相对路径或有效网址')
      dest = 'https://'+dest
    }
    if (!webImage(dest) && !/^mailto:/i.test(dest)) return toast('链接格式有误')
  }
  const label = (data.label || dest).replace(/[\[\]\\]/g,'\\$&')
  editor.replace('['+label+']('+dest.replace(/[\s()<>]/g,encode)+')')
  function encode(c) {return '%'+c.charCodeAt(0).toString(16)}
}

async function versions(doc) {
  if (doc.writing) return toast('请等待文件保存完成')
  const rows=await archive.list(doc.id).catch(()=>null)
  if (!rows) return toast('历史版本需要可用的 IndexedDB 存储')
  if (doc!==current) return
  if (doc.writing) return toast('请等待文件保存完成')
  const choice=await chooseRevision(doc,rows,archive,prefs.history)
  if (!choice || doc!==current) return
  if (choice.choice==='clear' || choice.choice==='clear-all') {
    const all=choice.choice==='clear-all'
    if (!await modal('清除历史版本','<p>将永久清除'+(all?'全部文档':'当前文档')+'的本地历史。草稿和磁盘文件保持不变。</p>','确认清除',true)) return
    for (const item of all?[...checkpoints.keys()]:[doc]) {
      clearTimeout(checkpoints.get(item))
      checkpoints.delete(item)
    }
    await archive.clear(all?null:doc.id)
    return toast('已清除历史版本')
  }
  if (choice.text==null) return
  if (doc.writing || doc.text!==choice.snapshot) return toast('编辑内容已变化，请重新对比')
  if (choice.text===doc.text) return toast('当前内容与所选版本一致')
  if (mode==='read') setMode(lastMode)
  autosave.pause(doc,'请确认恢复的内容')
  checkpoint(doc,doc.text,'恢复前')
  doc.photoRefs=choice.refs || []
  const caret=choice.caret ?? 0
  editor.replace(choice.text,caret,caret,0,editor.view.state.doc.length,'moye.reset')
  toast('已恢复到编辑区，可撤销。保存后才会写入文件')
}

// Resolve document-specific commands on open, including browser file handles
// and unsaved desktop drafts that have no path yet.
function menuItems(group) {
  switch (group) {
    case 'file': return [
      ['new','新建文档','plus'],['open','打开文件…','file'],['openFolder','打开文件夹…','folder',mod+'+Shift+O'],null,
      ['quickOpen','快速打开…','quick',mod+'+Alt+O'],['pin',locations.pinned(current)?'取消固定文档':'固定文档','pin'],
      ...(current.path && desktop?[['reveal',revealTitle,'folder']]:[]),null,
      ['save','保存','save'],['saveAs','另存为…','save'],
      ...(!desktop?[['download','下载 Markdown 副本','download']]:[]),
      ['history','历史版本','clock'],['backup','草稿备份与恢复…','download'],null,
      ['bundle','导出 Markdown 压缩包…','archive'],['html','导出 HTML','source'],
      ['pdf','导出 PDF…','download'],['print','系统打印…','print']
    ]
    case 'edit': {
      const {undo,redo}=editor.info()
      const edit=(id,title,disabled=false)=>[id,title,id,undefined,mode==='read' || disabled]
      return [
        edit('undo','撤销',!undo),edit('redo','重做',!redo),null,
        edit('bold','加粗'),edit('italic','斜体'),edit('strike','删除线'),edit('code','行内代码'),null,
        edit('link','插入链接'),edit('image','插入图片'),edit('table','插入表格'),edit('block','插入代码块')
      ]
    }
    case 'view': return [
      ['sidebar',app.classList.contains('no-side')?'展开侧边栏':'收起侧边栏','sidebar'],
      ['focus','专注模式','focus'],['theme',prefs.dark?'切换浅色模式':'切换深色模式',prefs.dark?'sun':'moon'],null,
      ['foldAll','折叠全部标题','fold',mode==='read'?'':mod+'+Alt+['],
      ['unfoldAll','展开全部标题','unfold',mode==='read'?'':mod+'+Alt+]'],null,
      ['larger','放大','plus',undefined,prefs.zoom>=170],['smaller','缩小','minus',undefined,prefs.zoom<=70],
      ['reset','恢复默认字号','reset']
    ]
    case 'search': return [
      ['find','查找与替换','search'],['outlineSearch','搜索与筛选标题','book'],
      ['workspaceSearch','全局搜索','workspaceSearch',mod+'+Alt+F'],null,
      ['lastEdit','返回上次编辑位置','back'],['editHistory','最近编辑位置…','clock']
    ]
    case 'tools': return [
      ['checkLinks','检查文档链接…','link'],
      ...(current.path || current.handle?[['compare','检查外部修改','file']]:[]),
      current.path ? ['retryImages','重新加载本地图片','image'] :
        current.images ? ['detach','取消图片文件夹关联','folder'] : ['attach','关联图片文件夹…','folder'],
      null,['settings','设置','settings']
    ]
    case 'help': return [['keys','快捷键','keyboard'],['licenses','开源许可','book']]
  }
}

async function action(id,button) {
  if (['live','source','read'].includes(id)) {
    setMode(!button && mode===id ? id==='read'?lastMode:'live' : id)
    return
  }
  switch (id) {
    case 'back': case 'forward': return travel(id==='back')
    case 'compare': return current.writing ? toast('请等待文件保存完成') : external.resolve(current)
    case 'dismissChange': return external.dismiss()
    case 'workspaceSearch': return workspace.search()
    case 'quickOpen': return workspace.quick()
    case 'editHistory': return workspace.quick(true)
    case 'lastEdit': return lastEdit()
    case 'pin': return togglePin(current)
    case 'docPin': return togglePin(selectedDoc)
    case 'reveal': case 'docReveal': {
      const doc=id==='reveal'?current:selectedDoc
      if (desktop && doc?.path) return native('reveal_doc',{path:doc.path})
      return toast('请先保存到本地文件')
    }
    case 'checkLinks': return workspace.checkLinks()
    case 'outlineSearch':
      app.classList.remove('no-side','focused')
      return outline.search(button?.closest('#toc')?undefined:true)
    case 'openFolder': return workspace.pick()
    case 'retryImages': return retryImages(current,toast)
    case 'new': return fresh()
    case 'open': return desktop ? queueOpen(await native('open_dialog')) : openFiles($('#openFile'),receive)
    case 'save': case 'saveAs': return save(id==='saveAs')
    case 'download': {
      const copy = {...current, handle:null}
      return saveFile(copy,true,null,true).then(result=>toast(result.message))
    }
    case 'bundle': case 'pdf': {
      if (printing || exporting || backingUp || workspace.busy()) return toast('请等待当前操作完成')
      exporting=true
      try {
        if (id==='bundle') {
          if (current.writing) return toast('请等待文档保存完成')
          return await bundleDialog(current,()=>current,workspace)
        }
        if (!await confirmImages(current,modal,()=>current)) return
        refresh()
        await exportPDF(current,render,headings,()=>current)
      } finally {exporting=false}
      return
    }
    case 'html':
      if (await confirmImages(current,modal,()=>current) && await exportPage(current,render))
        toast(desktop?'已导出 HTML 文件':'已请求下载 HTML 文件')
      return
    case 'attach': $('#directory').click();return
    case 'detach':
      current.images?.dispose()
      current.images = null
      redrawImages()
      return toast('已取消文件夹关联，图片文件未修改')
    case 'print': {
      if (printing || !await confirmImages(current,modal,()=>current)) return
      const doc=current, text=doc.text
      printing=true
      try {
        render(text)
        await doc.images?.ready?.()
        if (doc!==current) return
        const html=await render(text,{exporting:true})
        if(doc!==current || text!==doc.text) return toast('文稿已更改，请重新打印')
        article.innerHTML=html
        await Promise.allSettled([...article.querySelectorAll('img')].map(el=>el.decode()))
        await document.fonts.ready
        if (doc===current && text===doc.text) window.print()
      } finally {
        printing=false
        if (mode==='read') article.innerHTML=render(current.text)
        else article.replaceChildren()
      }
      return
    }
    case 'switch': return activate(docs[button.dataset.i])
    case 'rename': return rename(current)
    case 'docrename': return rename(selectedDoc)
    case 'clone': {
      const source=selectedDoc
      if (source.path && (!await activate(source) || source!==current)) return
      const copy=draft(source.name.replace(/(\.[^.]+)$/,' 副本$1'),source.text)
      Object.assign(copy,{imageBase:source.path || source.imageBase,photoRefs:source.photoRefs?.slice(),
        eol:source.eol,bom:source.bom,changedDraft:true,artwork:source.artwork})
      if (source.images?.clone) copy.images=source.images.clone()
      else if (copy.imageBase) attach(copy)
      return create(copy)
    }
    case 'remove': return removeDoc(selectedDoc)
    case 'sidebar': app.classList.toggle('no-side');return
    case 'focus': app.classList.toggle('focused');return
    case 'theme': prefs.dark=!prefs.dark;return appearance()
    case 'files': case 'toc': return toggleSection(id)
    case 'jump': return jump(+button.dataset.line)
    case 'top': return jump(1)
    case 'filter': {
      toggleSection('files',true)
      const filter = $('#filter')
      filter.hidden = !filter.hidden
      filter.value = ''
      list()
      if (!filter.hidden) filter.focus()
      return
    }
    case 'foldAll': case 'unfoldAll':
      return mode==='read' ? foldReader(article,id==='foldAll') : editor.foldAll(id==='foldAll')
    case 'keys':return keyHelp()
    case 'history': return versions(current)
    case 'backup': {
      if (backingUp || docs.some(d=>d.writing) || workspace.busy()) return toast('请等待文件操作完成')
      backingUp=true
      try {
        const restored=await backupDialog(store)
        if (restored) {
          $('#filter').value=''
          toggleSection('files',true)
          show(restored)
        }
      } finally {backingUp=false}
      return
    }
    case 'settings': {
      const values = await settingsForm(prefs,desktop)
      if (!values) return
      Object.assign(prefs,values,{remote:!!values.remote,history:!!values.history,autosave:!!values.autosave})
      if (!prefs.autosave) autosave.stop()
      appearance()
      updateStatus()
      redrawImages()
      return
    }
    case 'reset':case 'larger':case 'smaller':
      prefs.zoom = id==='reset'?100:Math.min(170,Math.max(70,prefs.zoom+(id==='larger'?10:-10)))
      return appearance()
    case 'docmenu':
      selectedDoc = docs[button.dataset.i]
      return popup(button,[['docPin',locations.pinned(selectedDoc)?'取消固定文档':'固定文档','pin'],
        ...(desktop && selectedDoc.path?[['docReveal',revealTitle,'folder']]:[]),
        ['docrename',selectedDoc.path?'文档位置 / 另存为':'重命名草稿','edit'],['clone','创建副本','copy'],null,
        ['remove',selectedDoc.path?'移除最近记录':'移除草稿','trash']])
    case 'licenses':return modal('开源许可','<pre>'+esc($('#notices').textContent)+'</pre>')
    case 'find':
      if (mode==='read') setMode(lastMode)
      return editor.find()
  }
  if (mode==='read') return toast('切回编辑模式即可修改')
  if (id==='heading') return popup(button,Array.from({length:7},(_,i)=>['h'+i,i?'标题 '+i:'正文','',mod+'+'+i]))
  if (id==='complete') return editor.complete()
  if (id==='image') return $('#photo').click()
  if (id==='link') return insertLink()
  editor.format(id)
}
function listen() {
  bindCopy(article,()=>current)
  bindReaderFolding(article,()=>current,reading.invalidate)
  editor.view.dom.addEventListener('moye-open-local-link',event=>openDocumentLink(event.detail).catch(error))
  editor.view.scrollDOM.addEventListener('scroll',scheduleView,{passive:true})
  app.addEventListener('click',scheduleView)
  window.addEventListener('focus',()=>current?.images?.retry?.().catch(error))
  window.addEventListener('pagehide',persistView)
  $('#filter').oninput = list
  $('#openFile').onchange = async e => {
    const files = Array.from(e.target.files)
    e.target.value=''
    for (const f of files) await receive(f).catch(error)
  }
  $('#photo').onchange = e => {photo(e.target.files[0]).catch(error);e.target.value=''}
  $('#directory').onchange = e => {
    const images = localImages(Array.from(e.target.files))
    e.target.value = ''
    if (!images.count) return toast('所选文件夹中未找到支持的图片')
    current.images?.dispose()
    current.images = images
    redrawImages()
    toast('已关联图片文件夹，仅对本次打开的文档生效')
  }
  editor.view.contentDOM.addEventListener('paste',e => {
    const file = e.clipboardData.files[0]
    if (file?.type.startsWith('image/')) {
      e.preventDefault()
      e.stopImmediatePropagation()
      photo(file).catch(error)
    }
  },true)
  window.addEventListener('dragover',e => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    document.body.classList.add('drag')
  })
  window.addEventListener('dragleave',e => {if (!e.relatedTarget) document.body.classList.remove('drag')})
  window.addEventListener('drop', async e => {
    document.body.classList.remove('drag')
    if (!e.dataTransfer.files.length) return
    e.preventDefault()
    e.stopPropagation()
    if ($('#dialog').open) return
    closeTable()
    const files = [...e.dataTransfer.files]
    const handles = [...e.dataTransfer.items].map(item => item.getAsFileSystemHandle?.().catch(()=>null))
    for (const [i,file] of files.entries()) {
      if (file.type.startsWith('image/')) await photo(file).catch(error)
      else await receive(file,await handles[i]).catch(error)
    }
  },true)
  narrow.onchange = () => app.classList.toggle('no-side',narrow.matches)
  document.addEventListener('visibilitychange',() => {if (document.hidden) {persistView();store.flushAll()}})
  window.addEventListener('beforeunload',event => {
    persistView()
    if (store.atRisk() || backingUp || exporting || autosave.waiting() || docs.some(d=>d.writing)) {
      store.flushAll()
      event.preventDefault()
      event.returnValue=true
    }
  })
  window.addEventListener('beforeprint',() => {if (!printing && mode!=='read') article.innerHTML=render(current.text)})
  window.addEventListener('afterprint',() => {if(mode!=='read') article.replaceChildren()})
  reader.onscroll = () => {
    if (mode!=='read') return
    scheduleView()
    highlight(reading.line())
  }
  reader.onclick = e => {
    const link = e.target.closest('a[href^="#"],a[data-document]')
    if (!link) return
    e.preventDefault()
    openDocumentLink(link.dataset.document || link.getAttribute('href')).catch(error)
  }
  reader.onkeydown=e=>{
    if (e.key==='Enter' && e.target.matches('a[data-document]')) {e.preventDefault();e.target.click()}
  }
}

async function start() {
  app.classList.toggle('no-side',narrow.matches)
  appearance()
  store = await library(doc => {
    autosave.cancel(doc)
    doc.handle = null
    if (doc.path) {doc.path=null;doc.images?.dispose();doc.images=null}
    if (current) {list(); remember('active',current.id)}
    toast('检测到另一窗口的修改，已保留冲突副本')
  },updateStatus)
  docs = store.docs
  locations=places(docs)
  for (const doc of docs) if (doc.dirty || doc.changedDraft) autosave.pause(doc,'请先确认恢复的草稿')
  initUI(action,group=>current && menuItems(group))
  workspace=createWorkspace({docs,modal,moved,locate,recordLocation,analyze,locations,jumpEdit,revealTitle,checkExternal:()=>external.poll(),
    busy:()=>closing,active:()=>current,activate,queueOpen,receive,fresh,error,toast,flush:doc=>store.flush(doc)})
  editor = createEditor($('#editor'),render,imageSrc,changed,position,refresh)
  outline=createOutline({editor,active:()=>current,readOnly:()=>mode==='read',refresh,analyze,jump})
  external=trackExternal({active:()=>current,blocked:()=>closing || workspace.busy(),modal,toast,status:updateStatus,
    apply:applyExternal,saveCopy:doc=>save(true,doc)})
  listen()
  const active = preferences('active','')
  if (desktop) {
    recentDocuments(docs,await native('recent_paths'))
    ready=true
    const paths=await native('drain_paths')
    if (paths.length) await queueOpen(paths)
    else if (!current) await activate(docs.find(d=>d.id===active) || docs[0])
  } else show(docs.find(d=>d.id===active) || docs[0])
  workspace.restore().catch(error)
}
start().catch(err=>{
  error(err)
  if (desktop) window.addEventListener('moye-close',()=>native('quit'),{once:true})
})
