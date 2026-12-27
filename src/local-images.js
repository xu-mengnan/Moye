function pathKey(path) {
  path = path.replaceAll('\\', '/').normalize('NFC')
  if (path.startsWith('/') || /[:\u0000-\u001f]/.test(path)) return ''
  const parts = path.split('/')
  if (parts.includes('..')) return ''
  return parts.filter(part => part && part !== '.').join('/')
}

function dataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reader.onabort = () => reject(reader.error || new Error('无法读取图片'))
    reader.readAsDataURL(file)
  })
}

export function localImages(files) {
  const full = new Map(), relative = new Map(), urls = new Map()
  for (const file of files) {
    if (!/^image\/(?:png|jpeg|gif|webp|avif)$/i.test(file.type)) continue
    const key = pathKey(file.webkitRelativePath || '')
    if (!key) continue
    full.set(key, file)
    relative.set(key.slice(key.indexOf('/') + 1), file)
  }

  function find(url) {
    let key
    try { key = pathKey(decodeURIComponent(url.trim().split(/[?#]/, 1)[0])) }
    catch { return '' }
    return relative.get(key) || full.get(key)
  }

  function resolve(url) {
    const file=find(url)
    if (!file) return ''
    if (!urls.has(file)) urls.set(file, URL.createObjectURL(file))
    return urls.get(file)
  }

  function dispose() {
    for (const url of urls.values()) URL.revokeObjectURL(url)
    urls.clear()
    relative.clear()
    full.clear()
  }

  // The Markdown renderer emits quoted src attributes and escapes raw HTML.
  // Only read files referenced in this export, once per distinct image.
  async function embed(html) {
    const pattern = /(<img\b[^>]*?\ssrc=")(blob:[^"]+)"/gi
    const needed = new Set(Array.from(html.matchAll(pattern), match => match[2]))
    const images = new Map()
    for (const [file, url] of [...urls]) {
      if (needed.has(url)) images.set(url, await dataUrl(file))
    }
    return html.replace(pattern, (tag, prefix, url) => images.has(url) ? prefix + images.get(url) + '"' : tag)
  }

  // Reuse the File objects, never another draft's revocable blob URLs.
  return { get count() { return full.size }, resolve, dispose, embed, find,
    clone:()=>localImages(full.values()) }
}
