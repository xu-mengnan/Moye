// Compare complete lines. Keep memory bounded for unrelated books or very
// large generated files. Oversized unmatched regions remain selectable as a
// single change, with no truncation of their contents when applied.
export function compareLines(local, disk) {
  // Pathological input (e.g. millions of blank lines) should not allocate an
  // array and an index for every line. Keep both texts intact as one change.
  const limit=150000
  const a=local.split('\n',limit+1), b=disk.split('\n',limit+1), changes=[]
  if (a.length>limit || b.length>limit) {
    return {a:[local],b:[disk],changes:local===disk?[]:[{from:0,to:1,other:0,end:1}],
      merge:selected=>selected.has(0)?disk:local}
  }
  let budget=1_500_000
  function add(i,j,x,y) {
    if (i!==x || j!==y) changes.push({from:i,to:x,other:j,end:y})
  }
  function scan(i,j,x,y,depth) {
    while (i<x && j<y && a[i]===b[j]) {i++;j++}
    while (x>i && y>j && a[x-1]===b[y-1]) {x--;y--}
    if (i===x || j===y) return add(i,j,x,y)
    const w=y-j+1, cost=w*(x-i+1)
    if (cost>budget) {
      if (!depth) return add(i,j,x,y)
      const index=new Map()
      for (let k=j;k<y;k++) index.set(b[k],index.has(b[k])?-1:k)
      // Split around a shared unique line near the middle.
      const mid=(i+x-1)>>1
      for (let k=0;k<x-i;k++) {
        const p=mid+(k%2?(k+1)/2:-(k/2))
        const q=index.get(a[p])
        if (p<i || p>=x || !(q>=j)) continue
        scan(i,j,p,q,depth-1)
        scan(p+1,q+1,x,y,depth-1)
        return
      }
      return add(i,j,x,y)
    }
    budget-=cost
    const dp=new Uint32Array(cost), at=(u,v)=>(u-i)*w+v-j
    for (let u=x-1;u>=i;u--) for (let v=y-1;v>=j;v--) {
      const k=at(u,v)
      dp[k]=a[u]===b[v]?1+dp[k+w+1]:Math.max(dp[k+w],dp[k+1])
    }
    let start=i, other=j, u=i, v=j
    while (u<x && v<y) {
      if (a[u]===b[v]) {
        add(start,other,u,v)
        start=++u
        other=++v
      } else if (dp[at(u+1,v)]>=dp[at(u,v+1)]) u++
      else v++
    }
    add(start,other,x,y)
  }
  scan(0,0,a.length,b.length,8)
  function merge(selected) {
    const result=[]
    let cursor=0
    changes.forEach(({from,to,other,end},i)=>{
      if (!selected.has(i)) return
      if (cursor<from) result.push(a.slice(cursor,from).join('\n'))
      if (other<end) result.push(b.slice(other,end).join('\n'))
      cursor=to
    })
    if (cursor<a.length) result.push(a.slice(cursor).join('\n'))
    return result.join('\n')
  }
  return {a,b,changes,merge}
}

export function compareDialog(modal,doc,data) {
  const diff=compareLines(doc.text,data.text)
  const {changes,merge}=diff
  const pending=modal('对比外部修改',
    '<p id="comparison-title"></p><div id="comparison"></div>'+
    '<small>勾选的部分采用磁盘内容，其余保留编辑区内容。应用后可撤销，按保存才写入文件。</small>'+
    '<div class="compare-actions"><button class="secondary" type="submit" value="reload">重新加载全部</button>'+
    '<button class="secondary" type="submit" value="copy">另存为…</button></div>',
    '应用到编辑区')
  document.querySelector('#comparison-title').textContent=doc.name+' · '+
    (changes.length?changes.length+' 处不同':'正文相同，文件编码标记或换行格式有变化')
  const panel=document.querySelector('#comparison')
  const selected=showChanges(panel,diff,'磁盘')
  return pending.then(value=>{
    if (!value || value.choice==='copy') return value
    return {text:value.choice==='reload'?data.text:merge(selected)}
  })
}

// A one-line edit can be a single character in a whole Chinese paragraph.
// Emphasize the changed span, keeping the full line as the unit of recovery.
function highlightChange(block,text,other) {
  const left=Array.from(text),right=Array.from(other)
  let start=0,end=left.length,tail=right.length
  while (start<end && left[start]===right[start]) start++
  while (end>start && tail>start && left[end-1]===right[tail-1]) {end--;tail--}
  const mark=document.createElement('mark')
  mark.textContent=left.slice(start,end).join('')
  block.append(left.slice(0,start).join(''),mark,left.slice(end).join(''))
}

export function showChanges(panel,{changes,a,b},source,onChange) {
  const pageSize=50, selected=new Set()
  function page(start) {
    panel.replaceChildren()
    for (let i=start;i<Math.min(start+pageSize,changes.length);i++) {
      const {from,to,other,end}=changes[i]
      const container=document.createElement('section')
      const label=document.createElement('label')
      const box=document.createElement('input')
      box.type='checkbox'
      box.checked=selected.has(i)
      box.onchange=()=>{
        if (box.checked) selected.add(i)
        else selected.delete(i)
        onChange?.(selected.size)
      }
      label.append(box,' 采用'+source+'内容 · 第 '+(i+1)+' 处')
      container.append(label)
      const inline=to===from+1 && end===other+1 && a[from] && b[other] &&
        a[from].length<=12000 && b[other].length<=12000
      for (const [lines,s,t,title] of [[a,from,to,'编辑区'],[b,other,end,source]]) {
        const block=document.createElement('pre')
        const range=s===t?'无对应行':'第 '+(s+1)+(t>s+1?'–'+t:'')+' 行'
        const header=document.createElement('strong')
        header.textContent=title+' · '+range
        block.append(header)
        const text=lines.slice(s,t).join('\n')
        if (inline) highlightChange(block,text,lines===a?b[other]:a[from])
        else pagedText(block,text || (s===t?'（无内容）':'（空行）'))
        container.append(block)
      }
      panel.append(container)
    }
    for (const [n,title] of [[start-pageSize,'上一页'],[start+pageSize,'下一页']]) {
      if (n<0 || n>=changes.length) continue
      const btn=document.createElement('button')
      btn.type='button'
      btn.textContent=title
      btn.onclick=()=>page(n)
      panel.append(btn)
    }
    panel.scrollTop=0
  }
  page(0)
  return selected
}

// Never place a multi-megabyte data URL into a single layout pass.
export function pagedText(block,text) {
  const content=document.createElement('span'), size=12000
  block.append(content)
  if (text.length<=size) {content.textContent=text;return}
  const nav=document.createElement('span'), counter=document.createElement('span')
  const prev=document.createElement('button'),next=document.createElement('button')
  nav.className='text-pages'
  prev.type=next.type='button'
  prev.textContent='上页'
  next.textContent='下页'
  nav.append(prev,counter,next)
  block.insertBefore(nav,content)
  // Do not split a UTF-16 surrogate pair across pages.
  const boundary=n=>n*size-(/[\uDC00-\uDFFF]/.test(text.charAt(n*size))?1:0)
  const pages=Math.ceil(text.length/size)
  function page(n) {
    content.textContent=text.slice(boundary(n),boundary(n+1))
    counter.textContent=(n+1)+' / '+pages
    prev.disabled=n===0
    next.disabled=n===pages-1
    prev.onclick=()=>page(n-1)
    next.onclick=()=>page(n+1)
    block.scrollTop=0
  }
  page(0)
}
