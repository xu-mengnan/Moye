import {characters,faceOf} from './fonts.js'

export const ink='#222e30',muted='#61716f',green='#176656',lineColor='#d5dfdc'
export const rect=(x,y,w,h,color)=>({type:'rect',x,y,w,h,color})
export const textItem=(text,x,y,size,color=ink,face='sans')=>({type:'text',text,x,y,size,color,face})
export const linkItem=(link,x,y,w,h)=>({type:'link',link,x,y,w,h})
export function place(page,items,x,y) {
  for (const item of items) page.push({...item,x:x+item.x,y:y+item.y})
}

const closing=/^[，。！？；：、）］｝】》」』”’…,.!?:;\])}]/u
const opening=/^[（［｛【《「『“‘([{]/u
const word=/^[a-zA-Z0-9_]+$/
function canBreak(a,b) {
  return !a || !b || (!opening.test(a) && !closing.test(b) && !(word.test(a) && word.test(b)))
}

function lineBox(atoms,base,leading,code) {
  const h=atoms.reduce((v,a)=>Math.max(v,a.h || 0),base*leading)
  const baseline=h/2+base*.36
  let x=0
  const items=[]
  for (let i=0;i<atoms.length;) {
    const a=atoms[i++]
    if (a.anchor) {items.push({type:'anchor',id:a.anchor,x,y:0});continue}
    if (a.src) {
      items.push({type:'image',src:a.src,x,y:(h-a.h)/2,w:a.w,h:a.h})
      if (a.run.link) items.push(linkItem(a.run.link,x,0,a.w,h))
      x+=a.w
      continue
    }
    const {run,size,face}=a
    let w=a.w,text=a.char
    while(i<atoms.length && atoms[i].run===run) {
      w+=atoms[i].w
      text+=atoms[i++].char
    }
    const y=baseline-(run.script===1?base*.38:run.script===-1?-base*.19:0)
    if (run.mark || (run.mono && !code))
      items.push(rect(x,y-size*.93,w,size*1.19,run.mark?'#fff0b3':'#eef4f2'))
    const color=run.color || ink
    items.push(textItem(text,x,y,size,color,face))
    if (run.strike) items.push(rect(x,y-size*.34,w,.6,color))
    if (run.link) {
      items.push(linkItem(run.link,x,y-size,w,size*1.35))
      items.push(rect(x,y+size*.16,w,.45,color))
    }
    x+=w
  }
  return {items,w:x,h}
}

// Work in PDF points from the start. Only a line's worth of glyph data is
// kept between break opportunities, including for unbroken URLs or code.
export function wrap(runs,width,size,metrics,{code=false,leading=1.65,maxHeight=500}={}) {
  const lines=[]
  let current=[],advance=0
  function flush(force=false,end=current.length) {
    const row=current.splice(0,end)
    if (force || row.length) lines.push(lineBox(row,size,leading,code))
    advance=current.reduce((s,a)=>s+a.w,0)
  }
  function push(atom) {
    if (advance+atom.w>width+.01 && advance>0) {
      let cut=current.length
      if (!code && atom.char) {
        for (;cut>0;cut--) {
          const before=current[cut-1],after=current[cut] || atom
          if (!before.anchor && canBreak(before.char,after.char)) break
        }
      }
      flush(false,cut || current.length)
      if (advance+atom.w>width+.01) flush()
    }
    if (!code && !current.length && atom.char===' ') return
    current.push(atom)
    advance+=atom.w
  }
  for (const run of runs) {
    if (run.newline) {flush(true);continue}
    if (run.anchor) {current.push({anchor:run.anchor,w:0});continue}
    if (run.src) {
      const {src}=run
      const wanted=src.em?src.em*size:src.natural
      const w=Math.min(width,wanted,maxHeight*src.width/src.height)
      const h=w*src.height/src.width
      if (run.display) {
        flush()
        const x=(width-w)/2
        const items=[{type:'image',src,x,y:0,w,h}]
        if(run.link) items.push(linkItem(run.link,x,0,w,h))
        lines.push({w:width,h,items,image:true})
      } else push({run,src,w,h})
      continue
    }
    const face=faceOf(run),s=size*(run.script ? .73 : run.mono && !code ? .94 : 1)
    const text=(run.text || '').replaceAll('\t','    ')
    for (const char of characters(text)) {
      if (char==='\n') {flush(true);continue}
      if (char==='\r') continue
      push({run,char,face,size:s,w:metrics.glyph(face,char).width*s/1000})
    }
  }
  flush()
  if (!lines.length) flush(true)
  return lines
}

export function fitText(text,width,size,face,metrics) {
  if (metrics.width(text,face,size)<=width) return text
  let line='',space=width-metrics.width('…',face,size)
  for(const char of characters(text)) {
    space-=metrics.glyph(face,char).width*size/1000
    if (space<0) break
    line+=char
  }
  return line+'…'
}
