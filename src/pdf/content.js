// Convert only the app's sanitized export HTML. Keep elements in an inert
// template; in particular a remote image must never bypass the user's setting.
const colors={keyword:'#804292',string:'#16715d',number:'#955328',comment:'#596d6c',
  title:'#265a9c',name:'#265a9c',literal:'#955328',built_in:'#255da7',meta:'#255da7'}

export function loadImage(url) {
  return new Promise((resolve,reject)=>{
    const img=new Image()
    const timer=setTimeout(()=>{img.src='';reject(Error('加载图片超时'))},10000)
    img.onload=()=>{clearTimeout(timer);resolve(img)}
    img.onerror=()=>{clearTimeout(timer);reject(Error('无法读取图片'))}
    img.referrerPolicy='no-referrer'
    if (/^https?:/i.test(url)) img.crossOrigin='anonymous'
    img.src=url
  })
}

async function picture(url,scale=1) {
  const img=await loadImage(url)
  const w=img.naturalWidth,h=img.naturalHeight
  if (!w || !h) throw Error('无法识别图片尺寸')
  const canvas=document.createElement('canvas')
  const ratio=Math.min(2048/w,2600/h,Math.sqrt(3600000/(w*h)),scale)
  canvas.width=Math.max(1,Math.round(w*ratio))
  canvas.height=Math.max(1,Math.round(h*ratio))
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(img,0,0,canvas.width,canvas.height)
  const preview=canvas.toDataURL('image/jpeg',.96)
  const data=atob(preview.split(',')[1])
  const bytes=new Uint8Array(data.length)
  for(let i=0;i<data.length;i++) bytes[i]=data.charCodeAt(i)
  const src={bytes,preview,width:canvas.width,height:canvas.height,natural:w*.75,jpeg:true}
  canvas.width=canvas.height=1
  return src
}

// Render the very same KaTeX markup and bundled webfonts as the reader.
// Large formulae are constrained by the available line or page at layout.
async function formula(el) {
  const box=document.createElement('div')
  const math=el.cloneNode(true)
  box.style.cssText='position:fixed;left:-30000px;top:0;display:inline-block;width:max-content;visibility:hidden'
  const style='display:inline-block;color:#1e302d;font:normal 48px/1.25 serif;padding:8px;white-space:nowrap'
  math.style.cssText=style
  box.append(math)
  document.body.append(box)
  try {
    math.getBoundingClientRect()
    await document.fonts.ready
    const w=Math.ceil(math.getBoundingClientRect().width),h=Math.ceil(math.getBoundingClientRect().height)
    if (!w || !h || w>12000 || h>5400) throw Error('公式尺寸超过限制')
    const styles=document.createElement('style')
    styles.textContent=document.getElementById('katex-styles').textContent+'.katex-display{margin:0}'
    math.prepend(styles)
    const markup=new XMLSerializer().serializeToString(math)
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'">'+
      '<foreignObject width="100%" height="100%">'+markup+'</foreignObject></svg>'
    const img=await picture('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg))
    return {...img,em:w/48}
  } finally {box.remove()}
}

function inline(node,style,runs) {
  if (node.nodeType===3) {
    if (node.data) runs.push({...style,text:node.data})
    return
  }
  if (node.nodeType!==1) return
  const tag=node.tagName
  if (tag==='BR') {runs.push({newline:true});return}
  if (tag==='INPUT') {
    if (node.type==='checkbox') runs.push({...style,text:node.checked?'☑  ':'☐  ',color:'#206c5c'})
    return
  }
  if (node.pdfMedia) {
    runs.push({...style,...node.pdfMedia})
    return
  }
  const next={...style}
  if (tag==='A') {
    const href=node.getAttribute('href')
    if (href && /^(?:#|https?:\/\/|mailto:)/i.test(href)) {
      next.link=href
      next.color='#1a7061'
    }
  }
  if (node.id) runs.push({anchor:node.id})
  if (tag==='STRONG' || tag==='B') next.bold=true
  if (tag==='EM' || tag==='I') next.italic=true
  if (tag==='DEL' || tag==='S') next.strike=true
  if (tag==='MARK') next.mark=true
  if (tag==='SUP' || tag==='SUB') next.script=tag==='SUP'?1:-1
  if (tag==='CODE') {next.mono=true;next.color='#1a6659'}
  for(const cls of node.classList) {
    if (cls.startsWith('hljs-') && Object.hasOwn(colors,cls.slice(5))) next.color=colors[cls.slice(5)]
    if (cls==='missing') next.color='#96552d'
  }
  for(const child of node.childNodes) inline(child,next,runs)
}

function children(el,style={}) {
  const runs=[]
  for(const child of el.childNodes) inline(child,style,runs)
  return runs
}

function blocksOf(root,titles) {
  const blocks=[]
  function read(parent,style={}) {
    let runs=[]
    function flush() {
      if (runs.some(r=>r.src || r.text?.trim())) blocks.push({...style,kind:'paragraph',runs})
      runs=[]
    }
    for (const el of parent.childNodes) {
      if (el.nodeType===3 && !runs.length && !el.data.trim()) continue
      const tag=el.tagName || ''
      if (!/^(?:H[1-6]|P|PRE|OL|UL|BLOCKQUOTE|DIV|SECTION|HR|TABLE|FIGURE|NAV)$/.test(tag)) {
        inline(el,{},runs)
        continue
      }
      flush()
      if (/^H[1-6]$/.test(tag)) {
        const h=titles.get(el.id)
        blocks.push({...style,kind:'heading',id:el.id,level:+tag[1],title:h?.title || el.textContent || '无标题',
          runs:children(el,{bold:true})})
      } else if (tag==='UL' || tag==='OL') {
        let n=el.start || 1
        for (const li of el.children) {
          const start=blocks.length
          const task=li.classList.contains('task')
          read(li,{...style,indent:(style.indent || 0)+1})
          const first=blocks[start]
          if (first) {
            if (!task && !style.toc) first.bullet=tag==='UL'?'•':(n++)+'.'
            if (li.id) first.anchor=li.id
          }
        }
      } else if (tag==='TABLE') {
        const rows=Array.from(el.rows,row=>Array.from(row.cells,cell=>({
          runs:children(cell,{bold:cell.tagName==='TH'}),align:cell.style.textAlign})))
        if (rows.length && rows[0].length) blocks.push({...style,kind:'table',rows})
      } else if (tag==='HR') blocks.push({...style,kind:'rule'})
      else if (tag==='BLOCKQUOTE') read(el,{...style,quote:true})
      else if (tag==='NAV') read(el,{...style,toc:true})
      else if (tag==='SECTION') {
        if (el.classList.contains('footnotes')) blocks.push({...style,kind:'rule'})
        read(el,{...style,note:el.classList.contains('footnotes')})
      } else if (tag==='PRE' || el.classList.contains('code-block')) {
        const code=el.querySelector('code') || el
        const lines=children(code,{mono:true})
        if (lines.at(-1)?.text) lines.at(-1).text=lines.at(-1).text.replace(/\n$/,'')
        blocks.push({...style,kind:'code',runs:lines})
      } else if (el.classList.contains('alert-title')) {
        blocks.push({...style,kind:'paragraph',runs:children(el,{bold:true,color:'#1a6b5c'})})
      } else read(el,style)
    }
    flush()
  }
  read(root)
  return blocks
}

export async function prepareDocument(html,headings,progress) {
  const template=document.createElement('template')
  template.innerHTML=html
  const root=template.content
  const titles=new Map(headings.map(h=>['section-'+h.id,h]))
  const cache=new Map(),warnings=new Set()
  let size=0,done=0
  const media=root.querySelectorAll('img,.katex-display,.katex')
  for (const el of media) {
    await progress(++done,media.length,'正在处理图片和公式')
    if (el.classList.contains('katex') && el.closest('.katex-display')) continue
    const math=el.tagName!=='IMG'
    const key=math?el.outerHTML:el.getAttribute('src')
    const label=math?el.querySelector('annotation')?.textContent || '公式':el.alt || '图片'
    try {
      if (!cache.has(key)) {
        const src=math?await formula(el):await picture(key,/^data:image\/svg/i.test(key)?3:1)
        size+=src.bytes.length
        cache.set(key,src)
      }
      el.pdfMedia={src:cache.get(key),display:math?el.classList.contains('katex-display'):true}
    } catch {
      el.pdfMedia={text:(math?'公式原文 · ':'图片未载入 · ')+label,color:'#995630'}
      warnings.add((math?'公式将显示原文':'图片无法嵌入')+' · '+label)
    }
    if (size>90*1024*1024) throw Error('图片总量过大，请压缩后再导出 PDF')
  }
  return {blocks:blocksOf(root,titles),warnings:[...warnings]}
}
