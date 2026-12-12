// Parse definitions as blocks, before Markdown's [label]: url rule. Labels
// are document-local map keys only. All HTML identifiers use ordinal numbers.
const marker = /^\[\^([^\s[\]\\]{1,256})\]/
const insideNote = Symbol('inside footnote')

function definition(state, line, end, silent) {
  if (state.env[insideNote] || state.sCount[line] - state.blkIndent >= 4) return false
  const start = state.bMarks[line] + state.tShift[line]
  if (!state.src.startsWith('[^', start)) return false
  const found = marker.exec(state.src.slice(start, state.eMarks[line]))
  if (!found || state.src[start + found[0].length] !== ':') return false
  if (silent) return true

  // A continuation needs four relative columns. Preserve interior blank
  // lines, but leave the next independent paragraph to the block parser.
  const indent = state.blkIndent + 4
  let next = line + 1
  while (next < end) {
    const nonempty = state.skipEmptyLines(next)
    if (nonempty >= end || state.sCount[nonempty] < indent) break
    next = nonempty + 1
  }
  const label = found[1]
  if (!state.env.footnotes.has(label)) {
    const first = state.src.slice(start + found[0].length + 1, state.eMarks[line]).trimStart()
    const rest = state.getLines(line + 1, next, indent, false)
    const content = rest ? first + '\n' + rest : first
    state.env.footnotes.set(label, {label, line:line+1, endLine:next, content, number:0, count:0})
  }
  state.line = next
  return true
}

function reference(state, silent) {
  // Delimiter lookahead and link labels must not reserve a footnote number.
  if (silent || state.linkLevel || !state.src.startsWith('[^', state.pos)) return false
  const found = marker.exec(state.src.slice(state.pos, Math.min(state.posMax, state.pos + 259)))
  if (!found) return false
  const [raw, label] = found
  if (state.env.footnotes.has(label)) {
    const token = state.push('footnote_ref', 'sup', 0)
    token.meta = {label}
    token.content = raw
  } else {
    state.pending += raw
  }
  state.pos += raw.length
  return true
}

function appendNotes(state) {
  const notes = state.env.footnotes
  if (!notes.size) return
  const queue = []
  function numberReferences(token) {
    // Count actual rendered references only, excluding image alt text.
    for (const child of token.children) {
      if (child.type !== 'footnote_ref') continue
      const note = notes.get(child.meta.label)
      if (!note.number) note.number = queue.push(note)
      child.meta.number = note.number
      child.meta.index = ++note.count
    }
  }
  for (const token of state.tokens) {
    if (token.type === 'inline') numberReferences(token)
  }
  if (!queue.length) return

  // Parsing a note may enqueue another note. Parse each once, even when
  // references form a cycle, and finish all counts before making backlinks.
  const section = new state.Token('footnotes_open', 'section', 1)
  section.attrSet('class', 'footnotes')
  section.attrSet('aria-label', '脚注')
  state.tokens.push(section, new state.Token('footnotes_list_open', 'ol', 1))
  for (const note of queue) {
    const item = new state.Token('footnote_open', 'li', 1)
    item.attrSet('id', 'fn-' + note.number)
    item.map = [note.line - 1, note.endLine]
    state.tokens.push(item)
    const body = []
    const env = Object.create(state.env)
    env[insideNote] = true
    env.references = Object.create(state.env.references || null)
    // Footnotes are nested content, never a second document header or
    // table of contents. Keep the inline and fenced-code rules unchanged.
    const nested = new state.md.block.State(note.content, state.md, env, body)
    nested.level = 3 // section > ol > li
    state.md.block.tokenize(nested, 0, nested.lineMax)
    for (const token of body) {
      if (token.map) token.map = token.map.map(offset => offset + note.line - 1)
      // Headings in notes must not change the document outline or anchors.
      if (token.type === 'heading_open' || token.type === 'heading_close') {
        token.type = token.type.replace('heading', 'paragraph')
        token.tag = 'p'
      }
      if (token.type === 'inline') {
        state.md.inline.parse(token.content, state.md, env, token.children)
        numberReferences(token)
      }
      state.tokens.push(token)
    }
    const backlinks = new state.Token('footnote_backrefs', '', 0)
    backlinks.meta = note
    const last = body.at(-1)
    if (last?.type === 'paragraph_close') state.tokens.splice(-1, 0, backlinks)
    else state.tokens.push(backlinks)
    state.tokens.push(new state.Token('footnote_close', 'li', -1))
  }
  state.tokens.push(new state.Token('footnotes_list_close', 'ol', -1), new state.Token('footnotes_close', 'section', -1))
}

export function installFootnotes(md) {
  md.core.ruler.before('block', 'footnotes_init', state => { state.env.footnotes = new Map() })
  md.block.ruler.before('reference', 'footnote_definition', definition,
    {alt:['paragraph','blockquote','reference','list']})
  md.inline.ruler.after('link', 'footnote_ref', reference)
  md.core.ruler.after('inline', 'footnotes_append', appendNotes)
  md.renderer.rules.footnote_ref = (tokens, i) => {
    const {number, index} = tokens[i].meta
    return `<sup class="footnote-ref"><a id="fnref-${number}-${index}" href="#fn-${number}" aria-label="脚注 ${number}">[${number}]</a></sup>`
  }
  md.renderer.rules.footnote_backrefs = (tokens, i) => {
    const {number, count} = tokens[i].meta
    let html = ''
    for (let n = 1; n <= count; n++) {
      const label = `返回脚注 ${number} 的第 ${n} 处引用`
      html += ` <a class="footnote-backref" href="#fnref-${number}-${n}" aria-label="${label}" title="${label}">↩${count > 1 ? n : ''}</a>`
    }
    return html
  }
}
