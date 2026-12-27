import MarkdownIt from 'markdown-it'
import { installBlocks } from './blocks.js'
import { installInlineMarks } from './inline-marks.js'
import { installFootnotes } from './footnotes.js'
import { installMath } from './math.js'
import { installCode, exportDiagrams } from './syntax.js'
import { parseLocalLink, headingId, headingLookup } from './links.js'

export const coverURI = 'moye://mountains'
export const imageData = /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z0-9+/]+=*$/i
export function webImage(url) {
  if (!/^https?:\/\//i.test(url)) return ''
  try { return new URL(url).href } catch { return '' }
}
export const escapeHtml = s => String(s).replace(/[&<>"']/g, x => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[x]))
function textOf(inline) {
  return inline.children.map(t => ['code_inline','text','math'].includes(t.type) ? t.content : t.type.endsWith('break') ? ' ' : '').join('')
}

export function markdownTools(imageSrc) {
  const md = new MarkdownIt({ html:false, breaks:true, linkify:true })
  installBlocks(md)
  installFootnotes(md)
  installInlineMarks(md)
  installMath(md)
  installCode(md)
  const image = md.renderer.rules.image
  md.renderer.rules.image = (tokens, i, options, env, self) => {
    const t = tokens[i]
    const url = t.attrGet('src')
    const src = imageSrc(url)
    if (!src) return '<span class="missing">图片未载入 · ' + escapeHtml(t.content || '图片') + '</span>'
    if (url === coverURI) t.attrSet('class', 'cover')
    t.attrSet('src', src)
    t.attrSet('referrerpolicy', 'no-referrer')
    return image(tokens, i, options, env, self)
  }
  md.renderer.rules.link_open = (tokens, i, options, env, self) => {
    const t = tokens[i], url = t.attrGet('href')
    if (/^(https?:\/\/|mailto:)/i.test(url)) {
      t.attrSet('rel', 'noopener noreferrer')
      t.attrSet('target', '_blank')
    } else if (!url.startsWith('#')) {
      if (parseLocalLink(url)?.path) {
        if (!env.exporting) t.attrs = [['data-document',url],['role','link'],['tabindex','0'],['title','打开本地文档']]
      } else t.attrs = [['title', '不支持此链接']]
    }
    return self.renderToken(tokens,i,options)
  }
  function parse(source, show, exporting=false, preview) {
    const env = {}, headings = [], sections = [], ids = new Set(), nextSuffix = new Map()
    let count = 0
    const tokens = md.parse(source, env)
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]
      if (t.type === 'heading_open') {
        const title = textOf(tokens[i+1]).trim() || '无标题'
        const base = headingId(title)
        let id = base, n = nextSuffix.get(base) || 1
        while (ids.has(id)) id = base + '-' + n++
        nextSuffix.set(base,n)
        ids.add(id)
        t.attrSet('id', 'section-' + id)
        headings.push({level:Number(t.tag[1]), line:t.map[0]+1, title, id})
        if (preview && t.level===0) sections.push({...headings.at(-1), endLine:t.map[1]})
      }
      if (t.type === 'inline') {
        const first = t.children[0]
        if (tokens[i-2]?.type === 'list_item_open' && first?.type === 'text' && /^\[[ xX]\]\s/.test(first.content)) {
          const done = first.content[1] !== ' '
          tokens[i-2].attrSet('class', done ? 'task done' : 'task')
          first.content = first.content.slice(4)
          const checkbox = new t.constructor('html_inline','',0)
          checkbox.content = '<input type="checkbox" disabled' + (done ? ' checked' : '') + '>'
          t.children.unshift(checkbox)
        }
        count += textOf(t).replace(/\s/g,'').length
      } else if (t.type === 'code_block' || t.type === 'fence') count += t.content.replace(/\s/g,'').length
    }
    if (!show) {
      if (preview) {
        preview.sections = sections
        preview.toc = tokens.filter(t=>t.type==='toc').map(t=>t.map[0]+1)
        preview.headings = preview.toc.length ? headings : []
        preview.notes = env.footnotes
      }
      return {headings, count}
    }
    env.headings = headings
    const lookup=headingLookup(headings)
    for (const t of tokens) {
      if (t.type !== 'inline') continue
      for (const child of t.children) {
        if (child.type !== 'link_open') continue
        const link = child.attrGet('href')
        if (link.startsWith('#')) {
          let id
          try { id = decodeURIComponent(link.slice(1)) } catch { continue }
          if (!id || (/^fn(?:ref)?-\d+(?:-\d+)?$/.test(id) && env.footnotes?.size)) continue
          const heading=lookup(id)
          if (heading) child.attrSet('href', '#section-' + encodeURIComponent(heading.id))
        }
      }
    }
    if (exporting) return exportDiagrams(tokens).then(diagrams =>
      md.renderer.render(tokens, md.options, {...env, diagrams, exporting}))
    return md.renderer.render(tokens, md.options, env)
  }
  return { analyze:(source, preview) => parse(source, false, false, preview), render:(source, opts) => parse(source, true, opts?.exporting) }
}

export function decodeDocument(buffer,keepRaw=false) {
  const b = new Uint8Array(buffer)
  const text = new TextDecoder('utf-8',{fatal:true}).decode(b)
  if (text.includes('\0')) throw Error('这不是 UTF-8 文本文件')
  const bom = b[0] === 239 && b[1] === 187 && b[2] === 191
  const eol = text.match(/\r\n?|\n/)?.[0] ?? '\n'
  const decoded={text:text.replace(/\r\n?/g,'\n'), eol, bom}
  if (keepRaw) decoded.raw=(bom?'\ufeff':'')+text
  return decoded
}

export function encodeDocument(doc) {
  return (doc.bom ? '\ufeff' : '') + doc.text.replace(/\n/g,doc.eol || '\n')
}

export function fileName(name) {
  let safe = name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').replace(/[ .]+$/,'') || '未命名'
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(safe)) safe = '_' + safe
  return /\.(?:md|markdown|mdown|mkd|txt|mdx)$/i.test(safe) ? safe : safe + '.md'
}
