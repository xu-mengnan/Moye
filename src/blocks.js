// Treat front matter as opaque text. Never execute or interpolate YAML values.
// Return a line count so editor offsets, outline and source stay aligned.
function headerLength(count, line, editingLine) {
  if (count < 3 || !/^\uFEFF?---[ \t]*$/.test(line(1))) return 0
  let key = false
  for (let i=2; i<=count; i++) {
    const value = line(i)
    if (/^(?:---|\.\.\.)[ \t]*$/.test(value)) return key ? i : 0
    if (i===editingLine && value.startsWith('/')) continue
    if (!value.trim() || /^\s*#/.test(value)) continue
    if (/^[^ \t#][^:\n]*:(?:\s|$)/.test(value)) key=true
    else if (!key || !/^(?:\s|-\s)/.test(value)) return 0
  }
  return 0
}
export function frontMatterLines(doc, editingLine) {
  if (doc.sliceString(0,1)!=='-' && doc.sliceString(0,1)!=='\uFEFF') return 0
  return headerLength(doc.lines, n=>doc.line(n).text, editingLine)
}

const types = {
  NOTE:'说明', TIP:'提示', IMPORTANT:'重要', WARNING:'警告', CAUTION:'注意'
}
export function alertType(line) {
  const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*$/i.exec(line)
  if (!match) return null
  const kind=match[1].toUpperCase()
  return {name:kind.toLowerCase(),title:types[kind]}
}

export const tocPattern = /^ {0,3}\[toc\][ \t]*$/i
export function installBlocks(md) {
  md.block.ruler.before('table','front_matter',(state,start,end,silent)=>{
    if (start || state.level || state.parentType!=='root') return false
    const length=headerLength(end,n=>state.src.slice(state.bMarks[n-1],state.eMarks[n-1]))
    if (!length) return false
    if (!silent) state.line=length
    return true
  })
  md.block.ruler.before('table','toc',(state,start,end,silent)=>{
    if (state.level || !tocPattern.test(state.src.slice(state.bMarks[start],state.eMarks[start]))) return false
    if (!silent) {
      const token=state.push('toc','nav',0)
      token.map=[start,start+1]
      state.line=start+1
    }
    return true
  },{alt:['paragraph']})

  // Only a literal first line of an actual quote opens an alert. Inspect it
  // before inline parsing so escaped text and code examples cannot match.
  md.core.ruler.after('block','alerts',({tokens})=>{
    for (let i=0;i<tokens.length;i++) {
      const open=tokens[i], inline=tokens[i+2]
      if (open.type!=='blockquote_open' || tokens[i+1]?.type!=='paragraph_open' ||
          inline?.type!=='inline' || inline.map?.[0]!==open.map[0]) continue
      const type=alertType(inline.content.split('\n',1)[0])
      if (!type) continue
      open.attrSet('class','md-alert alert-'+type.name)
      open.meta=type
      const br=inline.content.indexOf('\n')
      if (br<0) {
        tokens[i+1].hidden=tokens[i+3].hidden=true
        inline.content=''
      } else inline.content=inline.content.slice(br+1)
    }
  })
  md.renderer.rules.blockquote_open=(tokens,i,opts,env,self)=>{
    const heading=tokens[i].meta?.title
    return self.renderToken(tokens,i,opts)+(heading ? '<div class="alert-title">'+heading+'</div>\n' : '')
  }
  md.renderer.rules.toc=(tokens,i,opts,env)=>{
    const headings=env.headings || []
    if (!headings.length) return ''
    const min=headings.reduce((depth,h)=>Math.min(depth,h.level),6)
    return '<nav class="md-toc" aria-label="目录"><strong>目录</strong><ul>'+
      headings.map(h=>'<li style="--depth:'+(h.level-min)+'"><a href="#section-'+
        encodeURIComponent(h.id)+'">'+md.utils.escapeHtml(h.title)+'</a></li>').join('')+'</ul></nav>\n'
  }
}
