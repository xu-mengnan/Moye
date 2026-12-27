import {$,modal,toast} from './ui.js'
import {native,desktop} from './native.js'
import {portable,saveExport} from './files.js'
import {archiveBytes,bundleTitle,fileImage,fromDataURL,planBundle} from './markdown-bundle.js'

export async function bundleDialog(doc,active,workspace) {
  const {text,path,name,images,handle,imageBase}=doc
  const valid=()=>active()===doc && text===doc.text && name===doc.name && images===doc.images &&
    handle===doc.handle && path===doc.path && imageBase===doc.imageBase
  const pending=modal('导出 Markdown 压缩包',
    '<div id="bundle"><strong></strong><p role="status">正在检查图片…</p>'+
    '<div class="bundle-list" hidden></div><small></small></div>','导出 ZIP')
  const panel=$('#bundle'), confirm=$('#dialog footer .primary')
  const list=panel.querySelector('.bundle-list'),status=panel.querySelector('p')
  const details=panel.querySelector('small')
  panel.querySelector('strong').textContent=bundleTitle(name)+'.zip'
  confirm.disabled=true
  let plan,last=0
  const open=()=>panel.isConnected && $('#dialog').open
  const abort=()=>{throw new DOMException('已取消','AbortError')}
  function line(label,value,missing=false) {
    const row=document.createElement('div'),title=document.createElement('b'),detail=document.createElement('span')
    if (missing) row.className='missing'
    title.textContent=label
    detail.textContent=value
    row.append(title,detail)
    list.append(row)
  }
  async function prepare() {
    const result=await planBundle(doc,{
      async read(relative,url) {
        const linked=images?.find?.(url)
        if (linked) return fileImage(linked)
        if (desktop && (path || imageBase))
          return fromDataURL(await native('image',{path:path || imageBase,relative}))
        return fileImage(await workspace.picture(doc,relative))
      },
      cover:async()=>(await portable('](moye://mountains)')).slice(2,-1),
      async progress(i,n) {
        if (!open()) abort()
        if (performance.now()-last<45) return
        status.textContent='正在检查图片 '+(i+1)+' / '+n+'…'
        await new Promise(resolve=>setTimeout(resolve,0))
        last=performance.now()
        if (!open()) abort()
      }
    })
    if (!open()) return
    if (!valid()) throw Error('文稿已变更，请重新打包')
    const {assets,missing,remote,retained,updated,size}=plan=result
    const total=size<1048576?Math.ceil(size/1024)+' KiB':(size/1048576).toFixed(1)+' MiB'
    status.textContent='1 篇文稿 · '+assets.length+' 张图片 · 打包前 '+total+
      (missing.length?' · 缺少 '+missing.length+' 张':'')
    line(result.title+'.md','当前编辑区的内容，原文件保持不变')
    for (const item of missing) line('缺图 · '+item.source,item.why,true)
    for (const asset of assets) line(asset.path,asset.sources.join('、'))
    list.hidden=false
    const notes=[]
    if (missing.length) {
      confirm.textContent='仍然导出 ZIP'
      status.classList.add('warn')
      notes.push('缺少的图片将保留原引用。可取消后补图。'+
        (desktop && path?'':'也可通过「工具 → 关联图片文件夹」指定图片来源。'))
    }
    if (updated) notes.push('将更新包内 '+updated+' 处图片引用，解压时请保留 .assets 文件夹。')
    if (remote) notes.push(remote+' 处网络图片保留网址，不会下载。')
    if (retained) notes.push(retained+' 处嵌入图按原文保留。')
    notes.push('仅打包本篇和所引用的图片，不包含其他笔记、草稿或历史。分享前请核对清单。')
    details.textContent=notes.join('')
    confirm.disabled=false
  }
  prepare().catch(err=>{
    if (open() && err.name!=='AbortError') {
      status.classList.add('warn')
      status.textContent=err.message || '无法打包此文档'
    }
  })
  if (!await pending || !plan) return
  if (!valid()) return toast('文稿已变更，请重新打包')
  const file=new Blob([archiveBytes(plan)],{type:'application/zip'})
  const target=await saveExport(doc,plan.title+'.zip',file,'zip')
  if (target) toast(desktop?'已导出 Markdown 压缩包 · '+target:'已请求下载 '+plan.title+'.zip，请查看下载目录')
}
