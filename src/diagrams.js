import { parseMermaid, renderMermaid } from 'beautiful-mermaid'

// Render a bounded subset of Mermaid locally. Only ever display the generated
// SVG as an image, never splice its nodes into the editor or exported HTML.
const cache = new Map()
const palette = {
  bg:'#f5faf8', fg:'#203832', line:'#65988d', accent:'#217461',
  muted:'#4a6962', surface:'#e4f2ec', border:'#81b4a5', font:'Microsoft YaHei'
}

function flowchart(source) {
  // Support the common one-line "graph TD;A-->B;B-->C" notation too.
  if ((source.match(/&/g) || []).length > 50) return null
  const text = source.replace(/"[^"\n]*"|\[[^\]\n]*\]|;|-- +([^|\n;]+?) +-->|<?(?:-->|==>|-\.->|---|===)(?: *\|([^|\n]+)\|)?/g,
    (token, middle, after) => {
      if (token === ';') return '\n'
      if (middle) return ' -->|' + middle + '| '
      if (/^[-=<]/.test(token)) return ' ' + (after ? token.replace(/ +\|/, '|') : token) + ' '
      return token
    })
  const graph = parseMermaid(text)
  if (!graph.nodes.size || graph.nodes.size > 125 || graph.edges.length > 200) return null
  return text
}

async function render(source) {
  try {
    const src = source.replace(/^\s*%%[^\n]*/gm, '').trim()
    const text = /^(graph|flowchart)\s/i.test(src) ? flowchart(src)
      : /^(sequenceDiagram|stateDiagram(-v2)?|classDiagram|erDiagram)\s/i.test(src) ? src : null
    if (!text) return ''
    const svg = (await renderMermaid(text, palette))
      .replace(/@import url\('https:\/\/fonts\.googleapis\.com\/[^']+'\);/g, '')
    if (/@import|<\s*(?:script|image|foreignObject|a|iframe)\b|\bon\w+\s*=|url\(\s*[^#\s]/i.test(svg)) return ''
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  } catch {
    return ''
  }
}

export function diagram(source) {
  if (source.length > 12000 || source.split('\n').length > 220) return Promise.resolve('')
  if (!cache.has(source)) {
    if (cache.size >= 24) cache.delete(cache.keys().next().value)
    cache.set(source, render(source))
  }
  return cache.get(source)
}

export function paintDiagrams(parent, measured) {
  for (const el of parent.querySelectorAll('figure.diagram.loading')) {
    el.classList.remove('loading')
    diagram(el.querySelector('code').textContent).then(uri => {
      if (!el.isConnected) return
      if (!uri) {
        const note = document.createElement('figcaption')
        note.textContent = '图表未渲染，请检查 Mermaid 语法、大小或图表类型'
        el.prepend(note)
        measured?.()
        return
      }
      const img = new Image()
      img.alt = 'Mermaid 图表'
      img.onload = () => {
        if (el.isConnected) { el.replaceChildren(img); measured?.() }
      }
      img.src = uri
    })
  }
}
