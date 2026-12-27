// Keep encoded '#' in filenames distinct from a fragment. Decode exactly
// once, before checking for absolute paths, schemes and control characters.
export function parseLocalLink(url) {
  if (typeof url!=='string' || !url.trim()) return null
  const raw=url.trim(), hash=raw.indexOf('#')
  try {
    const path=decodeURIComponent((hash<0?raw:raw.slice(0,hash)).split('?',1)[0]).replaceAll('\\','/')
    const anchor=hash<0?'':decodeURIComponent(raw.slice(hash+1))
    if (/[\x00-\x1f\x7f]/.test(path+anchor) || /^[\/]/.test(path) || /[:?]/.test(path)) return null
    if (path && !/\.(?:md|markdown|mdown|mkd|mdx|txt)$/i.test(path)) return null
    if (!path && hash!==0) return null
    return {path,anchor}
  } catch { return null }
}

export function headingId(title) {
  return title.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu,'').trim().replace(/\s+/g,'-') || 'section'
}

export function findHeading(headings,anchor) {
  return headings.find(h=>h.id===anchor) || headings.find(h=>h.title===anchor) ||
    headings.find(h=>h.id===headingId(anchor)) || headings.find(h=>'section-'+h.id===anchor)
}

// Same precedence as interactive navigation. A repeated title refers to its
// first occurrence, whereas an explicit slug can select any occurrence.
export function headingLookup(headings) {
  const ids=new Map(), titles=new Map()
  for (const h of headings) {
    ids.set(h.id,h)
    if (!titles.has(h.title)) titles.set(h.title,h)
  }
  return anchor=>ids.get(anchor) || titles.get(anchor) || ids.get(headingId(anchor)) ||
    (anchor.startsWith('section-') && ids.get(anchor.slice(8)))
}

// Used only to match a document that already has a grant. Never create a
// new read grant from a link. User-selected folders have their own resolver.
export function siblingPath(base,relative) {
  if (!base) return ''
  const parts=base.replaceAll('\\','/').split('/')
  parts.pop()
  const root=base.startsWith('\\\\')?4:1
  for (const name of relative.split('/')) {
    if (!name || name==='.') continue
    if (name==='..') {
      if (parts.length<=root) return ''
      parts.pop()
    } else parts.push(name)
  }
  return parts.join('/')
}
