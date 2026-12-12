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

export async function copyCode(button, text) {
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
  button.textContent = success ? '已复制' : '请手动复制'
  clearTimeout(button.reset)
  button.reset = setTimeout(() => {button.textContent = '复制代码'}, 1800)
}

export function bindCopy(article) {
  article.addEventListener('click', event => {
    const button = event.target.closest('.copy-code')
    if (button) copyCode(button, button.parentElement.querySelector('code').textContent)
  })
  new MutationObserver(() => paintDiagrams(article)).observe(article, {childList:true})
}
