import {faceCss,characters} from './fonts.js'
import {loadImage} from './content.js'

export function pagePreview(panel,metrics) {
  const canvas=panel.querySelector('canvas'), holder=canvas.parentElement
  const prev=panel.querySelector('[data-page=previous]'),next=panel.querySelector('[data-page=next]')
  const number=panel.querySelector('input'),total=panel.querySelector('output')
  const detail=panel.querySelector('.pdf-description')
  const zoom=panel.querySelector('.pdf-fit')
  let current=0,book,frame,paint=0,links=[]
  function fit() {
    if (!book) return
    const width=(holder.clientWidth-28)/book.width
    const scale=Math.max(.01,holder.classList.contains('wide')?width:Math.min(width,(holder.clientHeight-28)/book.height))
    canvas.style.width=Math.floor(book.width*scale)+'px'
    canvas.style.height=Math.floor(book.height*scale)+'px'
  }
  const resize=new ResizeObserver(fit)
  resize.observe(holder)
  zoom.onclick=()=>{
    const wide=holder.classList.toggle('wide')
    zoom.setAttribute('aria-pressed',String(wide))
    zoom.textContent=wide?'适合整页':'适合宽度'
    fit()
  }
  function draw() {
    if (!book || !panel.isConnected) return
    const token=++paint
    const {pages,width,height,tocCount}=book
    const page=pages[current], scale=Math.min(2.5,2400/Math.max(width,height))
    canvas.width=Math.ceil(width*scale)
    canvas.height=Math.ceil(height*scale)
    canvas.hidden=false
    const ctx=canvas.getContext('2d')
    ctx.scale(scale,scale)
    ctx.fillStyle='white'
    ctx.fillRect(0,0,width,height)
    links=[]
    for (const item of page) {
      const {type,x,y,w,h,color}=item
      if (type==='text') {
        ctx.font=faceCss(item.face,item.size)
        ctx.fillStyle=color
        let left=x
        for(const char of characters(item.text)) {
          ctx.fillText(char,left,y)
          left+=metrics.glyph(item.face,char).width*item.size/1000
        }
      } else if(type==='rect') {
        ctx.fillStyle=color
        ctx.fillRect(x,y,w,h)
      } else if(type==='image') {
        loadImage(item.src.preview).then(img=>{
          if (paint===token) ctx.drawImage(img,x,y,w,h)
        }).catch(()=>{})
      } else if(type==='link' && item.link.startsWith('#')) {
        try {
          const target=book.targets.get(decodeURIComponent(item.link.slice(1)))
          if(target) links.push({...item,to:target.page})
        } catch {}
      }
    }
    number.max=pages.length
    zoom.disabled=false
    number.value=current+1
    total.textContent='/ '+pages.length
    prev.disabled=current===0
    next.disabled=current+1===pages.length
    detail.textContent=(current<tocCount?'目录 · ':'')+Math.round(width*25.4/72)+' × '+Math.round(height*25.4/72)+' mm'
    fit()
  }
  function go(index) {
    if (!book) return
    if (index!==current) holder.scrollTop=0
    current=Math.max(0,Math.min(book.pages.length-1,index))
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(draw)
  }
  prev.onclick=()=>go(current-1)
  next.onclick=()=>go(current+1)
  number.onchange=()=>go(Math.round(Number(number.value))-1)
  number.onkeydown=e=>{
    if (e.key==='Enter') {e.preventDefault();number.onchange()}
  }
  panel.onkeydown=e=>{
    if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
      e.preventDefault()
      go(current+(e.key==='ArrowLeft'?-1:1))
    }
  }
  function hit(e) {
    const box=canvas.getBoundingClientRect()
    const x=(e.clientX-box.left)*book.width/box.width, y=(e.clientY-box.top)*book.height/box.height
    return links.find(a=>a.x<=x && x<=a.x+a.w && a.y<=y && y<=a.y+a.h)
  }
  canvas.onmousemove=e=>{
    const target=hit(e)
    canvas.style.cursor=target?'pointer':'default'
    canvas.title=target?'跳到第 '+(target.to+1)+' 页':''
  }
  canvas.onclick=e=>{
    const target=hit(e)
    if(target) go(target.to)
  }
  return {
    update(layout){book=layout;go(current)},
    close(){paint++;resize.disconnect();cancelAnimationFrame(frame)}
  }
}
