// Measure and paint from the same installed faces as the editor. A PDF
// contains only the shapes used in this document, plus Unicode mappings.
// No local font files, network access or print drivers are required.
const em=192
export function faceCss(face,size) {
  const family=face.includes('mono') ? 'Consolas, "Liberation Mono", Menlo, monospace'
    : 'Arial, "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif'
  return (face.includes('italic')?'italic ':'')+(face.includes('bold')?'bold ':'')+size+'px '+family
}
export function faceOf(style) {
  return (style.mono?'mono':'sans')+(style.bold?'-bold':'')+(style.italic?'-italic':'')
}

let segmenter
export function characters(text) {
  if (typeof Intl.Segmenter!=='function' || !/[\p{M}\u200d\u{1f1e6}-\u{1f1ff}\u{1f3fb}-\u{1f3ff}]/u.test(text))
    return Array.from(text)
  segmenter ??= new Intl.Segmenter('zh',{granularity:'grapheme'})
  return Array.from(segmenter.segment(text),part=>part.segment)
}

export function fontMetrics() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=1
  const ctx=canvas.getContext('2d')
  const faces=new Map()
  let current
  function glyph(face,char) {
    let chars=faces.get(face)
    if (!chars) faces.set(face,chars=new Map())
    let g=chars.get(char)
    if (!g) {
      if (current!==face) {ctx.font=faceCss(face,em);current=face}
      const width=Math.round(ctx.measureText(char).width*1000/em)
      g={face,char,width}
      chars.set(char,g)
    }
    return g
  }
  function width(text,face,size) {
    let total=0
    for (const c of characters(text)) total+=glyph(face,c).width
    return total*size/1000
  }
  return {glyph,width}
}

// Simplify the two halves of a closed contour separately. The tolerance is
// less than 1/200 em. Using a stack bounds call depth for intricate glyphs.
function simplify(points) {
  const last=points.length-1, keep=new Uint8Array(points.length)
  const pending=[[0,last]]
  keep[0]=keep[last]=1
  while (pending.length) {
    const [start,end]=pending.pop()
    const [x,y]=points[start],dx=points[end][0]-x,dy=points[end][1]-y
    const length=dx*dx+dy*dy
    let split=0, distance=.76*.76
    for (let i=start+1;i<end;i++) {
      const ax=points[i][0]-x,ay=points[i][1]-y
      const f=length ? Math.max(0,Math.min(1,(dx*ax+dy*ay)/length)) : 0
      const d=(ax-f*dx)**2+(ay-f*dy)**2
      if (d>distance) {distance=d;split=i}
    }
    if (split) {
      keep[split]=1
      pending.push([start,split],[split,end])
    }
  }
  return points.filter((_,i)=>keep[i] && i!==last)
}

// Trace the perimeter of each ink region, with ink to the right. The
// even-odd fill keeps holes independent of contour order and winding.
function contours(pixels,w,h) {
  const stride=w+1, edges=new Uint8Array(stride*(h+1)), starts=[]
  const step=[1,stride,-1,-stride]
  function edge(p,dir) {
    if (!edges[p]) starts.push(p)
    edges[p]|=1<<dir
  }
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const offset=4*(y*w+x)+3
    if (pixels[offset]<110) continue
    const p=y*stride+x
    if (!y || pixels[offset-w*4]<110) edge(p,0)
    if (x===w-1 || pixels[offset+4]<110) edge(p+1,1)
    if (y===h-1 || pixels[offset+w*4]<110) edge(p+stride+1,2)
    if (!x || pixels[offset-4]<110) edge(p+stride,3)
  }
  const paths=[]
  for (const start of starts) while (edges[start]) {
    const path=[]
    let pos=start,dir=0
    do {
      const mask=edges[pos]
      if (!mask) throw Error('生成文字轮廓失败')
      if (mask & (1<<((dir+1)%4))) dir=(dir+1)%4
      else if (!(mask & (1<<dir))) dir=31-Math.clz32(mask)
      edges[pos]&=~(1<<dir)
      path.push([pos%stride,Math.floor(pos/stride)])
      pos+=step[dir]
    } while (pos!==start)
    path.push(path[0])
    const simple=simplify(path)
    if (simple.length>=3) paths.push(simple)
  }
  return paths
}

export function glyphPainter() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=em*2
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const unit=x=>Math.round(x*1000/em)
  return ({face,char,width})=>{
    ctx.font=faceCss(face,em)
    const m=ctx.measureText(char)
    const left=Math.ceil(m.actualBoundingBoxLeft)+3,top=Math.ceil(m.actualBoundingBoxAscent)+3
    const w=Math.max(1,Math.ceil(m.actualBoundingBoxRight)+left+3)
    const h=Math.max(1,Math.ceil(m.actualBoundingBoxDescent)+top+3)
    if (w>4096 || h>4096) throw Error('有一个文字组合过长，请拆分后导出')
    if (canvas.width<w || canvas.height<h) {
      canvas.width=Math.max(canvas.width,w)
      canvas.height=Math.max(canvas.height,h)
      ctx.font=faceCss(face,em)
    }
    ctx.clearRect(0,0,w,h)
    ctx.fillText(char,left,top)
    const pixels=ctx.getImageData(0,0,w,h).data
    const bounds=[unit(-left),unit(top-h),unit(w-left),unit(top)]
    // Emoji fonts may paint several colours under a single opaque contour.
    // Preserve those layers and transparency rather than tracing a silhouette.
    for (let i=0;i<pixels.length;i+=4) {
      if (pixels[i+3] && (pixels[i] || pixels[i+1] || pixels[i+2])) {
        const rgb=new Uint8Array(w*h*3),alpha=new Uint8Array(w*h)
        for (let j=0;j<w*h;j++) {
          rgb[3*j]=pixels[4*j]
          rgb[3*j+1]=pixels[4*j+1]
          rgb[3*j+2]=pixels[4*j+2]
          alpha[j]=pixels[4*j+3]
        }
        return {bounds,color:{rgb,alpha,w,h}}
      }
    }
    const paths=contours(pixels,w,h)
    const commands=[width+' 0 '+bounds.join(' ')+' d1']
    for (const path of paths) {
      path.forEach(([x,y],i)=>commands.push(unit(x-left)+' '+unit(top-y)+(i?' l':' m')))
      commands.push('h')
    }
    if (paths.length) commands.push('f*')
    return {bounds,commands:commands.join('\n')}
  }
}
