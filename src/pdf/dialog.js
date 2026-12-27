import {$,modal,toast} from '../ui.js'
import {icon} from '../icons.js'
import {desktop,native} from '../native.js'
import {download} from '../files.js'
import {preferences,remember} from '../library.js'
import {defaults,layoutPDF,dimensions} from './layout.js'
import {encodePDF} from './file.js'
import {fontMetrics} from './fonts.js'
import {prepareDocument} from './content.js'
import {pagePreview} from './preview.js'

const field=(name,title,min=10,max=65)=>'<label>'+title+'<input type="number" name="'+name+
  '" required min="'+min+'" max="'+max+'" step="0.1"></label>'
const option=(name,title)=>'<label class="pdf-check"><input type="checkbox" name="'+name+'">'+title+'</label>'
const levels=Array.from({length:6},(_,i)=>'<option value="'+(i+1)+'">至 '+(i+1)+' 级</option>').join('')
function formBody() {
  return '<div id="pdf-export">'+
    '<div class="pdf-preview" aria-label="PDF 分页预览">'+
      '<div class="pdf-paper"><canvas hidden aria-label="当前页预览"></canvas><span>正在排版…</span></div>'+
      '<div class="pdf-pages"><button type="button" class="icon-btn" data-page="previous" aria-label="上一页" disabled>'+icon('back')+'</button>'+
      '<input type="number" min="1" aria-label="预览页码" value="1" disabled><output>/ —</output>'+
      '<button type="button" class="icon-btn" data-page="next" aria-label="下一页" disabled>'+icon('forward')+'</button>'+
      '<button type="button" class="pdf-fit" aria-pressed="false" disabled>适合宽度</button>'+
      '<span class="pdf-description push"></span></div></div>'+
    '<fieldset class="pdf-options" aria-label="PDF 设置"><div class="pdf-title"><h3>页面设置</h3>'+
      '<button type="button" id="pdf-reset">恢复默认设置</button></div>'+
    '<div class="pdf-grid"><label>纸张<select name="paper"><option>A4</option><option>A5</option><option>B5</option>'+
      '<option>Letter</option><option value="custom">自定义</option></select></label>'+
      '<label>方向<select name="landscape"><option value="0">纵向</option><option value="1">横向</option></select></label>'+
      '<label>字号<select name="size">'+Array.from({length:8},(_,i)=>'<option value="'+(i+9)+'">'+(i+9)+' pt</option>').join('')+'</select></label></div>'+
    '<div class="pdf-grid two" id="pdf-custom" hidden>'+field('customW','宽度 (mm)',90,500)+field('customH','高度 (mm)',90,500)+'</div>'+
    '<h3>页边距 <small>mm</small></h3><div class="pdf-grid margins">'+
      field('top','上')+field('bottom','下')+field('left','左')+field('right','右')+'</div>'+
    '<h3>目录与书签</h3><div class="pdf-pair">'+option('toc','生成可点击目录')+
      '<select name="depth" aria-label="目录层级">'+levels+'</select></div>'+
    '<div class="pdf-pair">'+option('outline','PDF 书签')+option('numbers','显示页码')+'</div>'+
    '<h3>页眉与页脚</h3><div class="pdf-grid two"><label>页眉<input name="header" maxlength="160" placeholder="留空关闭"></label>'+
      '<label>页脚<input name="footer" maxlength="160" placeholder="留空关闭"></label></div>'+
    '<small>可用 {标题}、{章节}、{页码}、{总页数}</small>'+
    '<h3>章节分页</h3><div class="pdf-pair"><label for="pdf-level">另起一页</label>'+
      '<select id="pdf-level" name="breakLevel"><option value="0">仅指定章节</option>'+
      '<option value="1">一级标题</option><option value="2">一、二级标题</option><option value="3">一至三级标题</option></select></div>'+
    '<details id="pdf-breaks"><summary>指定章节 <span></span></summary>'+
      '<input type="search" placeholder="搜索要分页的章节" aria-label="搜索要分页的章节"><div></div></details>'+
    '</fieldset></div>'+
    '<div id="pdf-status" role="status"></div><details id="pdf-warnings" hidden><summary></summary><pre></pre></details>'
}

function settings(panel,headings,changed) {
  const field=key=>panel.querySelector('[name="'+key+'"]')
  const details=$('#pdf-breaks'),list=details.querySelector('div'),query=details.querySelector('input')
  const breaks=new Set()
  const counter=()=>details.querySelector('span').textContent=breaks.size?'（'+breaks.size+'）':''
  function fill() {
    list.replaceChildren()
    const q=query.value.trim().toLowerCase(),fragment=document.createDocumentFragment()
    for (const h of headings) {
      if (!h.title.toLowerCase().includes(q)) continue
      const label=document.createElement('label'),box=document.createElement('input')
      label.className='pdf-check'
      box.type='checkbox'
      box.value='section-'+h.id
      box.checked=breaks.has(box.value)
      box.onchange=()=>{
        if (box.checked) breaks.add(box.value)
        else breaks.delete(box.value)
        counter()
        changed()
      }
      label.append(box,'第 '+h.line+' 行 · '+h.title)
      fragment.append(label)
    }
    if (!fragment.childNodes.length) fragment.append('没有匹配的标题')
    list.append(fragment)
  }
  details.ontoggle=()=>{
    if (details.open) {
      fill()
      details.scrollIntoView({block:'nearest'})
    }
  }
  query.oninput=fill
  query.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
  function sync() {
    const custom=field('paper').value==='custom'
    $('#pdf-custom').hidden=!custom
    field('customW').disabled=field('customH').disabled=!custom
    field('depth').disabled=!field('toc').checked || !headings.length
    for(const key of ['toc','outline','breakLevel']) field(key).disabled=!headings.length
    details.hidden=!headings.length
  }
  function load(values) {
    for(const [key,fallback] of Object.entries(defaults)) {
      const input=field(key),v=typeof values?.[key]===typeof fallback?values[key]:fallback
      if (input.type==='checkbox') input.checked=v
      else {
        input.value=key==='landscape'?Number(v):v
        if ((input.value==='' && input.tagName==='SELECT') || !input.checkValidity()) input.value=key==='landscape'?0:fallback
      }
    }
    sync()
  }
  function read() {
    const result={}
    for(const [key,value] of Object.entries(defaults)) {
      const input=field(key)
      if (!input.checkValidity()) throw Error('请检查纸张尺寸或页边距')
      result[key]=input.type==='checkbox'?input.checked:key==='landscape'?input.value==='1':
        typeof value==='number'?Number(input.value):input.value
    }
    dimensions(result)
    return {...result,breaks}
  }
  panel.oninput=e=>{
    if (!e.target.name) return
    sync()
    changed()
  }
  $('#pdf-reset').onclick=()=>{
    breaks.clear()
    counter()
    query.value=''
    if(details.open) fill()
    load(defaults)
    changed()
  }
  load(preferences('pdf',defaults))
  return read
}

function base64(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(Error('无法读取 PDF 数据'))
    reader.readAsDataURL(file)
  })
}

export async function exportPDF(doc,render,headings,active) {
  const {text,name,images}=doc
  const title=name.replace(/\.[^.]+$/,'') || '文档'
  const pending=modal('导出 PDF',formBody(),'导出 PDF')
  const panel=$('#pdf-export'), form=panel.closest('form'), status=$('#pdf-status')
  form.noValidate=true // Page navigation is independent of the validated export settings.
  const options=panel.querySelector('fieldset'),button=form.querySelector('footer .primary')
  const previewPanel=panel.querySelector('.pdf-preview')
  const metrics=fontMetrics(),preview=pagePreview(previewPanel,metrics)
  const alive=()=>panel.isConnected && $('#dialog').open
  const current=()=>active()===doc && doc.text===text && images===doc.images && name===doc.name
  const abort=()=>{throw new DOMException('已取消','AbortError')}
  let source,layout,config,timer,file,busy=false,last=0
  const notice=(text,failed=false)=>{
    status.textContent=text
    status.classList.toggle('warn',failed)
  }
  async function progress(index,total,message) {
    if (!alive()) abort()
    if (performance.now()-last<35 && index<total) return
    notice(message+' · '+index+' / '+total)
    await new Promise(resolve=>setTimeout(resolve,0))
    last=performance.now()
    if (!alive()) abort()
  }
  function failed(err) {
    if (!alive() || err.name==='AbortError') return
    notice(err.message || '导出失败，请重试',true)
  }
  function refresh() {
    if (!source || !alive() || busy) return
    try {
      config=read()
      layout=layoutPDF(source,title,config,metrics)
      preview.update(layout)
      previewPanel.querySelector('input').disabled=false
      previewPanel.querySelector('.pdf-paper span').hidden=true
      button.disabled=false
      const toc=layout.tocCount?' · 目录 '+layout.tocCount+' 页':''
      const outline=layout.outline && layout.headings.length?' · '+layout.headings.length+' 个书签':''
      notice('共 '+layout.pages.length+' 页'+toc+outline)
    } catch(err) {
      layout=null
      button.disabled=true
      failed(err)
    }
  }
  const read=settings(options,headings,()=>{
    if (busy) return
    button.disabled=true
    clearTimeout(timer)
    timer=setTimeout(refresh,120)
  })
  button.disabled=true
  async function prepare() {
    const html=await render(text,{exporting:true})
    if (!alive()) return
    if (!current()) throw Error('文稿已切换或修改，请重新导出')
    source=await prepareDocument(html,headings,progress)
    if (!alive()) return
    if (source.warnings.length) {
      const warn=$('#pdf-warnings')
      warn.hidden=false
      warn.querySelector('summary').textContent=source.warnings.length+' 项图片或公式无法嵌入，请展开核对'
      warn.querySelector('pre').textContent=source.warnings.join('\n')
    }
    refresh()
  }
  async function generate() {
    if (!layout || busy || button.disabled) return
    if (!current()) throw Error('文稿已切换或修改，请重新导出')
    busy=options.disabled=button.disabled=true
    button.textContent='正在生成…'
    try {
      const blob=await encodePDF(layout,metrics,progress)
      if (!alive()) return
      if (!current()) throw Error('文稿已切换或修改，请重新导出')
      file=blob
      // Arbitrary header/footer content and document-specific page breaks
      // must not travel into another document.
      const {breaks,header,footer,...reusable}=config
      remember('pdf',reusable)
      form.requestSubmit()
    } finally {
      busy=options.disabled=button.disabled=false
      button.textContent='导出 PDF'
    }
  }
  form.addEventListener('submit',e=>{
    if (file) return
    e.preventDefault()
    e.stopImmediatePropagation()
    generate().catch(failed)
  },true)
  prepare().catch(failed)
  const result=await pending
  clearTimeout(timer)
  preview.close()
  if (!result || !file || !current()) return
  if (desktop) {
    const path=await native('export_pdf',{name:title+'.pdf',source:doc.path || null,data:await base64(file)})
    if (path) toast('已导出 '+layout.pages.length+' 页 PDF · '+path)
  } else {
    download(title+'.pdf',file,'application/pdf')
    toast('已请求下载 '+layout.pages.length+' 页 PDF，请查看下载目录')
  }
}
