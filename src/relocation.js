import { pathKey } from './native.js'

// Preserve the exact suffix (including filename case) when moving a directory.
// Match by component, so renaming "docs" won't rebind "docs-old".
function remap(path, from, to, directory) {
  if (!path) return
  if (pathKey(path)===pathKey(from)) return to
  if (!directory) return
  const windows=/^(?:[a-z]:[\\/]|\\\\)/i.test(from)
  const split=windows ? /[\\/]/ : '/'
  const parts=path.split(split)
  const count=from.split(split).length
  if (parts.length<=count) return
  const sep=windows?'\\':'/'
  if (pathKey(parts.slice(0,count).join(sep))===pathKey(from))
    return [to,...parts.slice(count)].join(sep)
}

// The native rename has already succeeded. Preserve identity, undo history,
// dirty buffers and the original disk revision for the next conflict check.
export function relocationPlan(docs,from,to,directory) {
  const moved=[], destinations=new Set()
  for (const doc of docs) {
    const path=remap(doc.path,from,to,directory)
    const imageBase=remap(doc.imageBase,from,to,directory)
    if (!path && !imageBase) continue
    const changes={}
    if (path) {
      changes.path=path
      changes.name=path.split(/[\\/]/).pop()
      destinations.add(pathKey(path))
    }
    if (imageBase) changes.imageBase=imageBase
    moved.push({doc,changes})
  }
  // A previously deleted destination can still have an editor buffer.
  // Never silently discard it or attach two buffers to the same new path.
  const affected=new Set(moved.map(m=>m.doc))
  const displaced=docs.filter(doc=>doc.path && !affected.has(doc) && destinations.has(pathKey(doc.path)))
  return {moved,displaced}
}
