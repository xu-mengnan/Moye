import {wrap,rect,place,lineColor} from './lines.js'

function columns(rows,count,width,padding,size,metrics) {
  // Allocate a minimum readable width, then distribute the remaining space
  // by the typical content length. One URL must not squeeze out other cells.
  const minimum=size*2+2*padding
  const weights=Array(count).fill(1)
  for(const row of rows.slice(0,100)) {
    for (let i=0;i<count;i++) {
      let length=0
      for (const run of row[i]?.runs || []) {
        if (run.src) {length=width;break}
        if (run.text) length+=metrics.width(run.text.slice(0,100),'sans',size)
        if (length>=width) break
      }
      weights[i]=Math.max(weights[i],Math.min(24,length/size)**.75)
    }
  }
  const sum=weights.reduce((a,b)=>a+b)
  return weights.map(w=>minimum+(width-count*minimum)*w/sum)
}

// Rows normally stay whole. For a cell taller than a sheet we split between
// lines, retaining all columns and repeating the header on the next page.
export function tableGroups(rows,width,height,base,metrics) {
  const size=Math.max(8,base*.87), pad=size*.55
  const cap=Math.max(1,Math.floor(width/(size*2+pad*2)))
  const groups=[]
  for (let start=0;start<rows[0].length;start+=cap) {
    const cells=rows.map(row=>row.slice(start,start+cap))
    const widths=columns(cells,cells[0].length,width,pad,size,metrics)
    const prepared=cells.map((row,n)=>{
      const lines=widths.map((w,i)=>wrap(row[i]?.runs || [],w-pad*2,size,metrics,{leading:1.45,maxHeight:height*.32}))
      const count=lines.reduce((v,col)=>Math.max(v,col.length),0)
      const linesH=Array.from({length:count},(_,j)=>lines.reduce((v,col)=>Math.max(v,col[j]?.h || 0),0))
      const h=linesH.reduce((a,b)=>a+b,2*pad)
      function draw(page,x,y,from=0,to=count) {
        const boxH=linesH.slice(from,to).reduce((a,b)=>a+b,2*pad)
        page.push(rect(x,y,width,boxH,n===0?'#e6f0ed':n%2?'#ffffff':'#f7f9f9'))
        page.push(rect(x,y,width,.55,lineColor),rect(x,y+boxH-.55,width,.55,lineColor))
        let left=x
        for (const [i,w] of widths.entries()) {
          page.push(rect(left,y,.55,boxH,lineColor))
          let top=y+pad
          for (let j=from;j<to;j++) {
            const line=lines[i][j]
            if (line) {
              const align=row[i]?.align, extra=w-2*pad-line.w
              const offset=align==='right'?extra:align==='center'?extra/2:0
              place(page,line.items,left+pad+offset,top)
            }
            top+=linesH[j]
          }
          left+=w
        }
        page.push(rect(left-.55,y,.55,boxH,lineColor))
        return boxH
      }
      return {draw,linesH,h}
    })
    const [header,first]=prepared
    if (header.h>height || (first && prepared.some((row,i)=>i && row.linesH.some(h=>h+2*pad+header.h>height))))
      throw Error('表头过高，页面无法同时容纳表头和正文。请调整纸张或缩短表头')
    const need=header.h+(first?Math.min(first.h,height-header.h):0)
    groups.push({rows:prepared,need,pad})
  }
  return groups
}

export function drawTable(group,flow,x) {
  const {rows,pad}=group
  const [header,...body]=rows
  function title() {flow.y+=header.draw(flow.page,x,flow.y)}
  function next() {flow.next();title()}
  title()
  for (const row of body) {
    if (row.h+header.h<=flow.height) {
      if (flow.y+row.h>flow.bottom+.01) next()
      flow.y+=row.draw(flow.page,x,flow.y)
      continue
    }
    let from=0
    while (from<row.linesH.length) {
      if (flow.y+2*pad+row.linesH[from]>flow.bottom+.01) next()
      let end=from,h=pad*2
      while (end<row.linesH.length && flow.y+h+row.linesH[end]<=flow.bottom+.01)
        h+=row.linesH[end++]
      if (end===from) throw Error('表格行高超过可打印区域，请增大页面')
      flow.y+=row.draw(flow.page,x,flow.y,from,end)
      from=end
    }
  }
}
