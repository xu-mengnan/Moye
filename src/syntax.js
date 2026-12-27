import hljs from 'highlight.js/lib/core'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import python from 'highlight.js/lib/languages/python'
import java from 'highlight.js/lib/languages/java'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import css from 'highlight.js/lib/languages/css'
import xml from 'highlight.js/lib/languages/xml'
import sql from 'highlight.js/lib/languages/sql'
import json from 'highlight.js/lib/languages/json'
import yaml from 'highlight.js/lib/languages/yaml'
import go from 'highlight.js/lib/languages/go'
import rust from 'highlight.js/lib/languages/rust'
import kotlin from 'highlight.js/lib/languages/kotlin'
import bash from 'highlight.js/lib/languages/bash'
import powershell from 'highlight.js/lib/languages/powershell'
import php from 'highlight.js/lib/languages/php'
import diff from 'highlight.js/lib/languages/diff'
import { diagram, paintDiagrams } from './diagrams.js'

const languages = {
  javascript, typescript, python, java, c, cpp, csharp, css, xml, sql,
  json, yaml, go, rust, kotlin, bash, powershell, php, diff
}
for (const [name, grammar] of Object.entries(languages)) hljs.registerLanguage(name, grammar)
hljs.registerAliases(['shell','zsh'], {languageName:'bash'})
export const codeLanguages=['text',...Object.keys(languages),'mermaid']

export const languageName = info => info.trim().split(/\s+/, 1)[0].toLowerCase()

// Never guess the language of pasted data or repeatedly tokenize a large log.
function highlight(source, language) {
  if (source.length > 64000 || !hljs.getLanguage(language)) return null
  return hljs.highlight(source, {language, ignoreIllegals:true})
}

// Reuse the pinned highlighter's token positions in CodeMirror. The HTML
// fallback is independent and source always remains editable without a tree.
export function highlightRanges(source, language, mark) {
  const root = highlight(source, language)?._emitter?.rootNode
  let offset = 0
  function walk(node) {
    if (typeof node === 'string') { offset += node.length; return }
    const start = offset
    for (const child of node.children) walk(child)
    if (node.scope && offset > start) mark(start, offset, 'hljs-' + node.scope.split('.')[0])
  }
  if (root?.children) walk(root)
}

export function installCode(md) {
  md.options.highlight = (code, lang) => highlight(code, languageName(lang))?.value || ''
  const plain = md.renderer.rules.code_block
  const fence = md.renderer.rules.fence
  for (const type of ['fence','code_block']) {
    md.renderer.rules[type] = (tokens, i, options, env, self) => {
      const t = tokens[i], lang = languageName(t.info)
      const code = (type === 'fence' ? fence : plain)(tokens, i, options, env, self)
      const copy = env.exporting ? '' : '<button type="button" class="copy-code">复制代码</button>'
      if (lang === 'mermaid') {
        const uri = env.diagrams?.get(t.content)
        if (uri) return '<figure class="diagram"><img alt="Mermaid 图表" src="' + uri + '"></figure>\n'
        if (!env.exporting) return '<figure class="diagram loading">' + code + '</figure>\n'
      }
      return '<div class="code-block">' + copy + code + '</div>\n'
    }
  }
}

export async function exportDiagrams(tokens) {
  const diagrams = new Map()
  for (const t of tokens) {
    if (t.type === 'fence' && languageName(t.info) === 'mermaid' && !diagrams.has(t.content))
      diagrams.set(t.content, await diagram(t.content))
  }
  return diagrams
}

export async function copyText(text) {
  let success = false
  try {
    await navigator.clipboard.writeText(text)
    success = true
  } catch {
    // Some desktop WebViews do not provide the asynchronous clipboard API.
    const field = document.createElement('textarea')
    field.value = text
    field.style.cssText = 'position:fixed;left:-10000px'
    const active = document.activeElement
    document.body.append(field)
    try {
      field.select()
      success = document.execCommand('copy')
    } catch {} finally {
      field.remove()
      active?.focus({preventScroll:true})
    }
  }
  return success
}

export async function copyCode(button, text) {
  const success=await copyText(text)
  const label = text => {
    if (button.hasAttribute('aria-label')) button.setAttribute('aria-label',text)
    else button.textContent=text
  }
  label(success ? '已复制' : '请手动复制')
  clearTimeout(button.reset)
  button.reset = setTimeout(() => label('复制代码'), 1800)
}

export function codeFoldButton(folded, lines) {
  const button=document.createElement('button')
  button.type='button'
  button.className='code-fold'
  button.dataset.lines=lines+' 行'
  toggleLabel(button,folded)
  return button
}

function toggleLabel(button, folded) {
  button.title=folded ? '展开代码块' : '折叠代码块'
  button.setAttribute('aria-label',button.title)
  button.setAttribute('aria-expanded',String(!folded))
}

// Preserve highlight spans (including multiline strings) and the exact
// contents of <code>. A wrapped visual line gets no additional number.
function numberLines(code) {
  const walker=document.createTreeWalker(code,NodeFilter.SHOW_TEXT)
  const nodes=[]
  while (walker.nextNode()) nodes.push(walker.currentNode)
  let number=0, atStart=true
  for (const node of nodes) {
    const text=node.data
    if (!atStart && !text.includes('\n')) continue
    const fragment=document.createDocumentFragment()
    let start=0
    while (start<text.length) {
      if (atStart) {
        const marker=document.createElement('span')
        marker.setAttribute('aria-hidden','true')
        marker.dataset.codeLine=String(++number)
        fragment.append(marker)
      }
      const newline=text.indexOf('\n',start)
      atStart=newline>=0
      const end=atStart ? newline+1 : text.length
      fragment.append(text.slice(start,end))
      start=end
    }
    node.replaceWith(fragment)
  }
  code.parentElement.style.setProperty('--digits',String(number).length)
  return number
}

export function bindCopy(article, current=()=>article) {
  article.addEventListener('click', event => {
    const button = event.target.closest('.copy-code')
    if (button) copyCode(button, button.closest('.code-block').querySelector('code').textContent)
  })
  const decorate=()=>{
    paintDiagrams(article)
    const doc=current()
    if (!doc) return
    const closed=doc.closedBlocks ??= new Set()
    article.querySelectorAll('.code-block').forEach((block,index)=>{
      const copy=block.querySelector(':scope > .copy-code')
      if (!copy) return
      const code=block.querySelector('code')
      const lines=numberLines(code)
      const tools=document.createElement('div')
      tools.className='code-tools'
      const label=document.createElement('span')
      label.className='code-language'
      label.textContent=Array.from(code.classList).find(c=>c.startsWith('language-'))?.slice(9) || '纯文本'
      tools.append(label)
      if (lines) {
        const button=codeFoldButton(closed.has(index),lines)
        block.classList.toggle('code-closed',closed.has(index))
        button.onclick=()=>{
          if (closed.has(index)) closed.delete(index)
          else closed.add(index)
          block.classList.toggle('code-closed',closed.has(index))
          toggleLabel(button,closed.has(index))
        }
        tools.append(button)
      }
      tools.append(copy)
      block.prepend(tools)
    })
  }
  new MutationObserver(decorate).observe(article, {childList:true})
  decorate()
}
