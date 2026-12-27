import { Text } from '@codemirror/state'
import { GFM, parser } from '@lezer/markdown'
import { normalizeReference, unescapeAll } from 'markdown-it/lib/common/utils.mjs'
import { frontMatterLines } from './blocks.js'
import { mathLanguage } from './math.js'
import { relativeImage } from './native.js'
import { markdownTools } from './markdown.js'
import { parseLocalLink } from './links.js'

const markdown = parser.configure([GFM,mathLanguage])
let notesParser

// Find the suffix in the original source, before converting offsets to
// UTF-8. A '#' within &#32; denotes a space, while &#35; is a real fragment.
function pathPart(url) {
  for (const match of url.matchAll(/\\[\\&?#]|&[a-z#][a-z0-9]{1,31};|[?#]/gi)) {
    const delimiter=unescapeAll(match[0]).search(/[?#]/)
    if (delimiter>=0) return url.slice(0,match.index+delimiter)
  }
  return url
}

// Return source ranges, never a regex replacement across the whole note.
// An image reference may occur before or after its [label]: definition.
function collect(text, result, kind, skip=0, outer, project) {
  const refs = new Set(), definitions = new Map()
  function range(node) {
    let {from,to}=node
    if (text[from]==='<' && text[to-1]==='>') {from++;to--}
    const url=text.slice(from,to)
    if (project) {
      from=project(from)
      to=from+url.length
    }
    if (kind==='Link') {
      const parsed=parseLocalLink(unescapeAll(url))
      if (!parsed) return null
      return {from,to,url,relative:parsed.path,anchor:parsed.anchor,part:pathPart(url)}
    }
    // Embedded images can be several megabytes and have no relative path.
    const relative=/^[a-z][\w+.-]*:/i.test(url) ? '' : relativeImage(unescapeAll(url))
    return {from,to,url,relative,part:relative ? pathPart(url) : url}
  }
  function add(item) {
    if (item) result.set(item.from,item)
  }
  function label(node) {
    return normalizeReference(text.slice(node.from+1,node.to-1))
  }
  markdown.parse(text).iterate({enter(cursor) {
    if (cursor.to<=skip) return false
    if (kind==='Link' && cursor.name==='Image') return false
    if (cursor.name===kind) {
      const node=cursor.node, url=node.getChild('URL')
      if (url) add(range(url))
      else {
        const ref=node.getChild('LinkLabel')
        const end=node.getChildren('LinkMark')[1]
        const start=node.from+(kind==='Image'?2:1)
        if (end) refs.add(ref && ref.to-ref.from>2 ? label(ref) : normalizeReference(text.slice(start,end.from)))
      }
    } else if (cursor.name==='LinkReference') {
      const node=cursor.node, ref=node.getChild('LinkLabel'), url=node.getChild('URL')
      if (url && ref && !definitions.has(label(ref))) definitions.set(label(ref),range(url))
    }
  }})
  for (const key of refs) add(definitions.get(key) || outer?.get(key))
  return definitions
}

function references(text,kind) {
  const marker=kind==='Image'?'![':'['
  if (!text.includes(marker)) return []
  const result=new Map(), preview={}
  if (text.includes('[^')) {
    notesParser ??= markdownTools(()=>'')
    notesParser.analyze(text,preview)
  }
  const notes=preview.notes
  const lines=notes?.size || /^\ufeff?---/.test(text) ? text.split('\n') : null
  const doc=lines && Text.of(lines.slice())
  const end=doc && frontMatterLines(doc)
  // Footnote definitions can resemble link definitions or indented code.
  // Parse them in their own scope, just as the reader does. Blanking their
  // source lines keeps every other offset intact.
  if (notes) for (const note of notes.values()) {
    for (let i=note.line-1;i<note.endLine;i++) lines[i]=' '.repeat(lines[i].length)
  }
  const outer=collect(notes?.size ? lines.join('\n') : text,result,kind,end ? doc.line(end).to : 0)
  if (notes) for (const note of notes.values()) {
    if (!note.number || !note.content.includes(marker)) continue
    const body=Text.of(note.content.split('\n'))
    collect(note.content,result,kind,0,outer,pos=>{
      const line=body.lineAt(pos)
      // The parser strips the label and continuation indent, not line ends.
      return doc.line(note.line+line.number-1).to-(line.to-pos)
    })
  }
  return [...result.values()].filter(r=>text.slice(r.from,r.to)===r.url).sort((a,b)=>a.from-b.from)
}

export const images=text=>references(text,'Image')
export const documentLinks=text=>references(text,'Link')

export function localURLs(text) {
  return [...new Set(images(text).filter(i=>i.relative).map(i=>unescapeAll(i.url)))]
}
