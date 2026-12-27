// Markdown-it supplies root block ranges. Nested quote/list headings stay
// navigable, but they are never used as cut points in the surrounding text.
export function sectionsOf(doc,headings) {
  const stack=[], sections=[]
  for (let i=headings.length-1;i>=0;i--) {
    const h=headings[i]
    while (stack.length && stack.at(-1).level>h.level) stack.pop()
    const next=stack.at(-1)
    const section={...h,index:i,limit:next?.index ?? headings.length,
      from:doc.line(h.line).from,to:next?.from ?? doc.length}
    sections.push(section)
    stack.push(section)
  }
  return sections.reverse()
}

export function peers(sections,section) {
  const next=sections[section.limit]
  let prev=section.index-1
  while (prev>=0 && sections[prev].level>section.level) prev--
  return {up:sections[prev]?.level===section.level ? sections[prev] : null,
    down:next?.level===section.level ? next : null}
}

export function canShift(sections,section,delta) {
  for (let i=section.index;i<section.limit;i++) {
    const level=sections[i].level+delta
    if (level<1 || level>6) return false
  }
  return true
}

function shiftTitle(doc,h,delta) {
  const first=doc.line(h.line), last=doc.line(h.endLine), level=h.level+delta
  if (h.line===h.endLine) {
    const marker=/^( {0,3})(#{1,6})(?=\s|$)/.exec(first.text)
    if (!marker) throw Error('标题标记已变化，请重试')
    return {from:first.from+marker[1].length,to:first.from+marker[0].length,insert:'#'.repeat(level)}
  }
  // Preserve a Setext underline whenever the new depth permits one.
  if (level<3) return {from:last.from,to:last.to,
    insert:last.text.replace(/[=-]+/,s=>(level===1?'=':'-').repeat(s.length))}
  const title=doc.sliceString(first.from,last.from-1).split('\n').map(s=>s.trim()).join(' ')
  return {from:first.from,to:last.to,insert:'#'.repeat(level)+' '+title.replace(/(^|\s)(#+)$/,'$1\\$2')}
}

function splitEnd(text) {
  const end=text.match(/\n*$/)[0]
  return [text.slice(0,text.length-end.length),end]
}

// Reorder the original spans. Leave their separating line breaks in place,
// even when the last section has no trailing newline.
function swap(doc,from,middle,to,forward) {
  const [left,gap]=splitEnd(doc.sliceString(from,middle))
  const [right,tail]=splitEnd(doc.sliceString(middle,to))
  return {from,to,insert:right+gap+left+tail,offset:forward?right.length+gap.length:0}
}

export function sectionChange(doc,sections,section,action,target) {
  if (!section || section!==sections[section.index]) throw Error('章节已变化，请重试')
  const {from,to,index,limit}=section
  const expected=sections.slice(), group=sections.slice(index,limit)
  if (action==='delete') {
    expected.splice(index,limit-index)
    return {from,to,insert:'',offset:0,expected}
  }
  if (action==='duplicate') {
    const [body,tail]=splitEnd(doc.sliceString(from,to))
    const gap=tail.length>=2?'':'\n'.repeat(2-tail.length)
    expected.splice(limit,0,...group)
    return {from:to,to,insert:gap+body+tail,offset:gap.length,expected}
  }
  if (action==='promote' || action==='demote') {
    const delta=action==='promote'?-1:1
    if (!canShift(sections,section,delta)) throw Error('整节标题须在一级到六级之间')
    let cursor=from,insert=''
    for (const h of group) {
      const edit=shiftTitle(doc,h,delta)
      insert+=doc.sliceString(cursor,edit.from)+edit.insert
      cursor=edit.to
      expected[h.index]={...h,level:h.level+delta}
    }
    return {from,to:cursor,insert,offset:0,expected}
  }
  if (action==='up' || action==='down') {
    target=peers(sections,section)[action]
    action=action==='up'?'before':'after'
  }
  if (!target || target!==sections[target.index] || !['before','after'].includes(action)) return
  if (target.index>=index && target.index<limit) return
  const at=action==='before'?target.from:target.to
  if (at>=from && at<=to) return
  const point=action==='before'?target.index:target.limit
  expected.splice(index,group.length)
  expected.splice(point>index?point-group.length:point,0,...group)
  const edit=at<from?swap(doc,at,from,to,false):swap(doc,from,to,at,true)
  return {...edit,expected}
}

// Refuse a move that swallows a following section into a fence, table or
// Setext heading. The editor gets a single undoable transaction or no edits.
export function checkChange(doc,edit,analyze) {
  const preview={}
  const source=doc.sliceString(0,edit.from)+edit.insert+doc.sliceString(edit.to)
  analyze(source,preview)
  if (preview.sections.length!==edit.expected.length || preview.sections.some((h,i)=>
    h.level!==edit.expected[i].level || h.title!==edit.expected[i].title))
    throw Error('这次调整会改变其他标题，请检查空行、围栏或标题格式后重试')
  return edit
}
