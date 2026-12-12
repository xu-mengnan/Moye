// Keep the CodeMirror and markdown-it boundaries identical. Only a run of
// exactly two equals signs is a delimiter, not an equality test with spaces.
function highlightSides(text, pos, end) {
  if (pos + 1 >= end || text[pos + 1] !== '=' ||
      text[pos - 1] === '=' || text[pos + 2] === '=') return null
  const open = pos + 2 < end && !/\s/.test(text[pos + 2])
  const close = pos > 0 && !/\s/.test(text[pos - 1])
  return open || close ? {open, close} : null
}

// Superscripts and subscripts use plain text. A backslash may escape the
// delimiter, another backslash or a space. Never consume a link or footnote.
function scriptEnd(text, pos, end, escaped) {
  const char = text[pos]
  if (text[pos - 1] === char || (char === '^' && text[pos - 1] === '[')) return -1
  for (let i = pos + 1; i < end; i++) {
    const c = text[i]
    if (c === char) return i > pos + 1 && text[i + 1] !== char ? i : -1
    if (/\s/.test(c) || c === '[' || c === ']' || c === '`' || c === '$') return -1
    if (c === '\\' && [char, '\\', ' '].includes(text[i + 1])) {
      escaped?.(i)
      i++
    }
  }
  return -1
}

const highlight = {resolve:'Highlight', mark:'InlineMark'}

// Autolink parsers can include a trailing "==" in the URL. For an explicitly
// highlighted bare link, keep that pair for the closing delimiter instead.
function highlightedURL(text, pos, end) {
  const start = pos + 2
  if (!/^https?:\/\//i.test(text.slice(start, start + 8))) return ''
  const candidate = text.slice(start, Math.min(end, start + 4096))
  const stop = candidate.indexOf('==')
  if (stop < 0 || !/[\s，。！？、,.;!?]|^$/.test(text[start + stop + 2] || '')) return ''
  const url = candidate.slice(0, stop)
  return /^https?:\/\/[^\s<>`[\]\\]+$/i.test(url) ? url : ''
}

export const inlineLanguage = {
  defineNodes: ['Highlight', 'Superscript', 'Subscript', 'InlineMark'],
  parseInline: [{
    name: 'InlineMarks',
    parse(cx, next, pos) {
      if (next === 61) {
        const sides = highlightSides(cx.text, pos - cx.offset, cx.text.length)
        if (!sides) return -1
        cx.addDelimiter(highlight, pos, pos + 2, sides.open, sides.close)
        const url = highlightedURL(cx.text, pos - cx.offset, cx.text.length)
        return url ? cx.addElement(cx.elt('URL', pos + 2, pos + 2 + url.length)) : pos + 2
      }
      if (next !== 94 && next !== 126) return -1
      const escapes = []
      const close = scriptEnd(cx.text, pos - cx.offset, cx.text.length, i => {
        escapes.push(cx.elt('Escape', cx.offset + i, cx.offset + i + 2))
      })
      if (close < 0) return -1
      const last = close + cx.offset
      return cx.addElement(cx.elt(next === 94 ? 'Superscript' : 'Subscript', pos, last + 1, [
        cx.elt('InlineMark', pos, pos + 1), ...escapes, cx.elt('InlineMark', last, last + 1)
      ]))
    }
  }]
}

function tokenize(state, silent) {
  const {src, pos, posMax} = state
  const char = src[pos]
  if (char === '=') {
    const sides = highlightSides(src, pos, posMax)
    if (!sides || silent) return false
    state.push('text', '', 0).content = '=='
    state.delimiters.push({
      marker:61, length:0, token:state.tokens.length - 1, end:-1, ...sides
    })
    // Core linkification still validates and formats this text token.
    const url = state.md.options.linkify && highlightedURL(src, pos, posMax)
    if (url) state.pending += url
    state.pos += 2 + (url ? url.length : 0)
    return true
  }
  if (char !== '~' && char !== '^') return false
  const close = scriptEnd(src, pos, posMax)
  if (close < 0) return false
  if (!silent) {
    const tag = char === '^' ? 'sup' : 'sub'
    const raw = src.slice(pos + 1, close)
    state.push(tag + '_open', tag, 1).markup = char
    state.push('text', '', 0).content = raw.replace(/\\([\\ ~^])/g,
      (match, c) => c === char || c === '\\' || c === ' ' ? c : match)
    state.push(tag + '_close', tag, -1).markup = char
  }
  state.pos = close + 1
  return true
}

// Use markdown-it's delimiter pairing, which respects nested emphasis, link
// labels, inline code and escapes without re-parsing or rewriting source text.
function highlightPairs(state, delimiters) {
  for (const pair of delimiters) {
    if (pair.marker !== 61 || pair.end < 0) continue
    const open = state.tokens[pair.token], close = state.tokens[delimiters[pair.end].token]
    Object.assign(open, {type:'mark_open', tag:'mark', nesting:1, markup:'==', content:''})
    Object.assign(close, {type:'mark_close', tag:'mark', nesting:-1, markup:'==', content:''})
  }
}

export function installInlineMarks(md) {
  md.inline.ruler.after('strikethrough', 'inline_marks', tokenize)
  md.inline.ruler2.before('fragments_join', 'inline_marks', state => {
    highlightPairs(state, state.delimiters)
    for (const meta of state.tokens_meta) {
      if (meta?.delimiters) highlightPairs(state, meta.delimiters)
    }
  })
}
