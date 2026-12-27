import {MapMode} from '@codemirror/state'
import {preferences,remember} from './library.js'

const list=value=>Array.isArray(value)?value:[]
const limit=40
const location=(doc,offset,text)=>{
  const line=text.lineAt(offset)
  return {id:doc.id,offset,line:line.number,column:offset-line.from+1,length:text.length,version:doc.version}
}

// Store document identities and positions only. Opening, scrolling, following
// a link or saving must never replace the last actual edit.
export function places(docs,read=preferences,write=remember) {
  const ids=new Set(docs.map(d=>d.id))
  const pinned=new Set(list(read('pinned',[])).filter(id=>ids.has(id)))
  let recent=list(read('recent',[])).filter(id=>ids.has(id))
  let edits=list(read('edits',[])).filter(e=>e && ids.has(e.id) &&
    [e.length,e.offset,e.line,e.column].every(n=>Number.isSafeInteger(n) && n>=0) &&
    e.offset<=e.length && e.line && e.column).slice(0,limit)
  let timer
  function flush() {
    if (!timer) return
    clearTimeout(timer)
    timer=null
    write('edits',edits)
  }
  function schedule() {
    clearTimeout(timer)
    timer=setTimeout(flush,250)
  }
  function touch(doc) {
    recent=[doc.id,...recent.filter(id=>id!==doc.id)].slice(0,100)
    write('recent',recent)
  }
  function pin(doc) {
    if (pinned.has(doc.id)) pinned.delete(doc.id)
    else pinned.add(doc.id)
    write('pinned',[...pinned])
  }
  function clear(doc) {
    edits=edits.filter(item=>item.id!==doc.id)
    schedule()
  }
  function remove(doc) {
    if (pinned.has(doc.id)) pin(doc)
    recent=recent.filter(id=>id!==doc.id)
    write('recent',recent)
    clear(doc)
    flush()
  }
  function written(doc) {
    for (const item of edits) {
      if (item.id===doc.id && item.length===doc.text.length) item.version=doc.version
    }
    schedule()
  }
  function changed(doc,changes,text,head) {
    // Keep existing offsets in sync as the user inserts lines above them.
    // Positions deleted by a replacement are dropped, never guessed.
    const updated=[]
    for(const item of edits) {
      if (item.id!==doc.id) {updated.push(item);continue}
      if (item.length!==changes.length) continue
      const offset=changes.mapPos(item.offset,1,MapMode.TrackDel)
      if (offset!=null) updated.push(location(doc,offset,text))
    }
    edits=updated
    if (head!=null && !changes.empty) {
      let pos,atSelection=false
      changes.iterChangedRanges((a,b,from,to)=>{
        if (head>=from && head<=to) {pos=head;atSelection=true}
        else if (!atSelection) pos=to
      })
      if (pos!=null) {
        const item=location(doc,pos,text)
        // Consecutive typing on one line is one destination.
        edits=edits.filter(e=>e.id!==item.id || e.line!==item.line)
        edits.unshift(item)
        edits.length=Math.min(edits.length,limit)
      }
    }
    schedule()
  }
  function valid(doc,item) {
    if (!doc || doc.id!==item.id || (item.version && doc.version!==item.version)) return false
    return doc.path && !doc.loaded && !doc.dirty || doc.text.length===item.length
  }
  function history() {
    const byId=new Map(docs.map(d=>[d.id,d]))
    return edits.map(edit=>({doc:byId.get(edit.id),edit})).filter(r=>valid(r.doc,r.edit))
  }
  return {pin,remove,touch,written,changed,flush,clear,history,valid,
    pinned:doc=>pinned.has(doc.id),order:()=>new Map(recent.map((id,i)=>[id,i]))}
}
