import {wrap,place,rect,textItem,linkItem,fitText,ink,green,muted,lineColor} from './lines.js'
import {tableGroups,drawTable} from './table.js'

export const papers={A4:[210,297],A5:[148,210],B5:[176,250],Letter:[215.9,279.4]}
export const defaults={paper:'A4',landscape:false,customW:210,customH:297,left:20,right:20,top:21,bottom:20,
  size:11,header:'{标题}',footer:'',numbers:true,toc:true,depth:3,outline:true,breakLevel:0}
export const mm=72/25.4

export function dimensions(options) {
  const {paper,customW,customH,landscape,size}=options
  let [w,h]=papers[paper] || [customW,customH]
  const margins=['top','right','bottom','left'].map(key=>options[key])
  if (![w,h,size,...margins].every(Number.isFinite) || Math.min(w,h)<90 || Math.max(w,h)>500 ||
      size<9 || size>16 || margins.some(m=>m<10 || m>65))
    throw Error('请检查纸张尺寸、字号和页边距')
  if (landscape) [w,h]=[h,w]
  const width=w*mm,height=h*mm
  const [top,right,bottom,left]=margins.map(v=>v*mm)
  const area=width-left-right,room=height-top-bottom
  if (area<180 || room<200) throw Error('页边距过大，请给正文留出更多空间')
  return {width,height,top,right:width-right,bottom:height-bottom,left,area,room}
}
function cursor(geo,initial=[]) {
  return {pages:[initial],page:initial,y:geo.top,height:geo.room,bottom:geo.bottom,
    next(){
      if (this.pages.length>=5000) throw Error('单份 PDF 最多 5,000 页，请分篇导出')
      this.page=[]
      this.pages.push(this.page)
      this.y=geo.top
    },
    start(need,before=0,forced=false) {
      if (!this.page.length) return
      if (forced || this.y+need+before>this.bottom+.01) this.next()
      else this.y+=before
    }
  }
}

function paragraphs(blocks,geo,options,metrics) {
  const out=[],base=options.size
  for(const b of blocks) {
    if (b.toc && options.toc) continue
    const heading=b.kind==='heading',code=b.kind==='code'
    const indent=Math.min((b.indent || 0)*base*1.7,geo.area*.35)
    const x=geo.left+indent, width=geo.area-indent
    const before=heading?base*1.22:b.indent?base*.35:base*.72
    if (b.kind==='table') {
      for (const group of tableGroups(b.rows,width,geo.room,base,metrics))
        out.push({...b,group,x,before,need:group.need})
      continue
    }
    if (b.kind==='rule') {
      out.push({...b,x,width,before:base,need:base*.55})
      continue
    }
    const size=heading?base*[0,1.88,1.46,1.24,1.11,1.04,1][b.level]:
      base*(code ? .87 : b.note ? .88 : 1)
    const pad=code||b.quote?base*.84:0
    const runs=heading&&!b.runs.length?[{text:b.title,bold:true}]:b.runs
    const lines=wrap(runs,width-2*pad,size,metrics,{code,leading:heading?1.38:code?1.51:1.68,
      maxHeight:geo.room-2*pad-(heading?0:Math.min(geo.room*.4,base*5.2))})
    const height=lines.reduce((sum,l)=>sum+l.h,0)+pad*2
    const need=heading || (code && height<geo.room*.36)?height:
      lines.slice(0,2).reduce((sum,l)=>sum+l.h,0)+2*pad
    const force=heading && ((options.breakLevel>0 && b.level<=options.breakLevel) || options.breaks?.has(b.id))
    out.push({...b,heading,code,x,width,before,size,pad,lines,need:Math.min(need,geo.room),height,force})
  }
  return out
}

function drawParagraph(block,flow) {
  const {lines,x,width,size,pad,code,quote,bullet}=block
  let start=0
  while (start<lines.length) {
    let end=start,h=pad*2
    while(end<lines.length && flow.y+h+lines[end].h<=flow.bottom+.01)
      h+=lines[end++].h
    if (end===start) {
      if (!flow.page.length) throw Error('内容行高超过页面，请增大纸张')
      flow.next()
      continue
    }
    if (end===lines.length-1 && end-start>=3 && !code && !lines[end].image) h-=lines[--end].h
    if (pad) {
      flow.page.push(rect(x,flow.y,width,h,code?'#f3f6f6':'#f0f7f4'))
      if (quote) flow.page.push(rect(x,flow.y,2,h,green))
    }
    if (start===0 && bullet) {
      const bx=bullet==='•'?x-size*1.23:Math.max(4,x-size*(bullet.length*.56+.34))
      flow.page.push(textItem(bullet,bx,flow.y+pad+size*1.18,size,green))
    }
    flow.y+=pad
    for (let j=start;j<end;j++) {
      place(flow.page,lines[j].items,x+pad,flow.y)
      flow.y+=lines[j].h
    }
    flow.y+=pad
    start=end
    if (start<lines.length) flow.next()
  }
}

function bodyPages(blocks,geo,options,metrics) {
  const flow=cursor(geo),headings=[]
  const parts=paragraphs(blocks,geo,options,metrics)
  for (const [i,b] of parts.entries()) {
    let need=b.need
    if (b.heading) {
      // Reserve the following text, code lines, image or table header before
      // placing a heading. Respect an explicit break on the next chapter.
      for(let j=i+1;j<parts.length && !parts[j].force;j++) {
        const next=parts[j]
        const extra=next.before+next.need
        if (need+extra>geo.room) {
          const first=next.lines?.[0]
          if (first) need=Math.min(geo.room,need+next.before+first.h+next.pad*2)
          break
        }
        need+=extra
        if (!next.heading) break
      }
    }
    flow.start(need,b.before,b.force)
    if (b.heading) {
      const {title,id,level}=b
      headings.push({title,id,level,page:flow.pages.length-1,y:flow.y})
    }
    if (b.anchor) flow.page.push({type:'anchor',id:b.anchor,x:b.x,y:flow.y})
    if (b.group) drawTable(b.group,flow,b.x)
    else if (b.kind==='rule') {
      flow.page.push(rect(b.x,flow.y+2,b.width,.75,lineColor))
      flow.y+=b.need
    } else drawParagraph(b,flow)
  }
  return {pages:flow.pages,headings}
}

function contents(headings,geo,options,metrics) {
  const selected=options.toc?headings.filter(h=>h.level<=options.depth):[]
  if (!selected.length) return []
  const flow=cursor(geo),numbers=[]
  const min=selected.reduce((n,h)=>Math.min(n,h.level),6)
  function caption() {
    const first=flow.pages.length===1
    const label=first?'目录':'目录 · 续'
    flow.page.push(textItem(label,geo.left,flow.y+(first?23:15),first?22:14,ink,'sans-bold'))
    flow.y+=first?37:25
    flow.page.push(rect(geo.left,flow.y,geo.area,1,green))
    flow.y+=12
  }
  caption()
  for (const h of selected) {
    const primary=h.level===min
    const size=Math.min(12,options.size)*(primary?1.03:.96)
    const indent=Math.min(geo.area*.26,(h.level-min)*size*1.35)
    const left=geo.left+indent
    const rows=wrap([{text:h.title,bold:primary,color:primary?ink:'#334846'}],
      geo.right-left-48,size,metrics,{leading:1.5})
    const gap=primary?size*.5:size*.28
    const need=rows.reduce((sum,l)=>sum+l.h,gap)
    if (flow.y+need>geo.bottom && flow.page.length>2) {flow.next();caption()}
    flow.y+=gap
    for (const [j,row] of rows.entries()) {
      if (flow.y+row.h>geo.bottom) {flow.next();caption()}
      place(flow.page,row.items,left,flow.y)
      if (j===rows.length-1) {
        const y=flow.y+size*1.1
        const x1=left+row.w+9,x2=geo.right-37
        if (x2>x1) flow.page.push(rect(x1,y-size*.25,x2-x1,.55,lineColor))
        const item=textItem('',0,y,size,green,primary?'sans-bold':'sans')
        numbers.push({item,h})
        flow.page.push(item)
      }
      flow.page.push(linkItem('#'+encodeURIComponent(h.id),left,flow.y,geo.right-left,row.h))
      flow.y+=row.h
    }
  }
  // Reserve a fixed number column. Filling it now cannot reflow the TOC.
  for(const {item,h} of numbers) {
    item.text=String(h.page+flow.pages.length+1)
    item.x=geo.right-metrics.width(item.text,item.face,item.size)
  }
  return flow.pages
}

function runningText(pages,headings,tocCount,geo,options,title,metrics) {
  let section='',idx=0
  for (const [i,page] of pages.entries()) {
    let first=true
    const fmt=pattern=>pattern.replace(/\{(标题|章节|页码|总页数)\}/g,(_,name)=>
      ({标题:title,章节:current,页码:String(i+1),总页数:String(pages.length)})[name])
    let current=i<tocCount?'目录':section
    while (idx<headings.length && headings[idx].page===i) {
      const h=headings[idx++]
      if (first && (h.y<=geo.top+2 || !current)) current=h.title
      section=h.title
      first=false
    }
    const size=8.5, pageNo=options.numbers?(i+1)+' / '+pages.length:''
    const w=metrics.width(pageNo,'sans',size)
    const header=fitText(fmt(options.header),geo.area,size,'sans',metrics)
    const footer=fitText(fmt(options.footer),geo.area-w-12,size,'sans',metrics)
    const y=geo.bottom+(geo.height-geo.bottom)*.57+2
    if (header) {
      page.unshift(textItem(header,geo.left,geo.top*.48+1,size,muted),
        rect(geo.left,geo.top-8,geo.area,.65,lineColor))
    }
    if (pageNo || footer) page.push(rect(geo.left,geo.bottom+7,geo.area,.65,lineColor))
    if (footer) page.push(textItem(footer,geo.left,y,size,muted))
    if (pageNo) page.push(textItem(pageNo,geo.right-w,y,size,muted))
  }
}

export function layoutPDF(document,title,options,metrics) {
  const geo=dimensions(options)
  const {pages:body,headings}=bodyPages(document.blocks,geo,options,metrics)
  const toc=contents(headings,geo,options,metrics)
  const pages=[...toc,...body]
  const targets=new Map()
  for(const h of headings) {
    h.page+=toc.length
    targets.set(h.id,h)
  }
  for(const [i,page] of pages.entries()) {
    for(const item of page) {
      if (item.type==='anchor' && !targets.has(item.id)) targets.set(item.id,{page:i,y:item.y})
    }
  }
  runningText(pages,headings,toc.length,geo,options,title,metrics)
  return {width:geo.width,height:geo.height,pages,tocCount:toc.length,headings,targets,title,outline:options.outline}
}
