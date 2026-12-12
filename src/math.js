import katex from 'katex'

// Both parsers use the same delimiter rules. Keep prices like "$5 and $10"
// and unmatched delimiters as ordinary Markdown. Skip escaped dollar signs.
function mathEnd(source, start, max) {
  if (source[start] !== '$') return -1
  const display = source[start + 1] === '$'
  const begin = start + (display ? 2 : 1)
  if (!display && /\s/.test(source[begin])) return -1
  const limit = Math.min(max, begin + 8192)
  for (let p = begin; p < limit; p++) {
    const c = source[p]
    if (c === '\\') { p++; continue }
    if (c === '\n' && !display) return -1
    if (c !== '$') continue
    if (display && source[p+1] !== '$') continue
    if (p === begin || (!display && (/\s/.test(source[p-1]) || /\d/.test(source[p+1])))) return -1
    return p + (display ? 2 : 1)
  }
  return -1
}

export const mathLanguage = {
  defineNodes: ['Math'],
  parseInline: [{
    name: 'Math',
    parse(cx, next, pos) {
      if (next !== 36) return -1
      const end = mathEnd(cx.text, pos - cx.offset, cx.text.length)
      return end < 0 ? -1 : cx.addElement(cx.elt('Math', pos, end + cx.offset))
    }
  }]
}

export function formula(raw) {
  const displayMode = raw.startsWith('$$')
  const n = displayMode ? 2 : 1
  try {
    return katex.renderToString(raw.slice(n, -n), {
      displayMode, trust: false, throwOnError: true, strict: 'ignore', maxSize: 20, maxExpand: 500
    })
  } catch {
    return null
  }
}

export function installMath(md) {
  md.inline.ruler.before('escape', 'math', (state, silent) => {
    const end = mathEnd(state.src, state.pos, state.posMax)
    if (end < 0 || end > state.posMax) return false
    if (!silent) state.push('math', 'math', 0).content = state.src.slice(state.pos, end)
    state.pos = end
    return true
  })
  md.renderer.rules.math = (tokens, index) => {
    const raw = tokens[index].content
    return formula(raw) || '<code class="math-invalid" title="公式暂时无法解析">' + md.utils.escapeHtml(raw) + '</code>'
  }
}
