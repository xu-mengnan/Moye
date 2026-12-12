import { headingSnapshot,restoreHeadings } from './folding.js'
import { codeFolds,restoreCodeFolds } from './code-blocks.js'
import { preferences,remember } from './library.js'

// Separate from the draft record: moving the caret must not update the
// revision, conflict with another window or make a clean document dirty.
const key=id=>'view/'+id
const offset=n=>Number.isSafeInteger(n) && n>0 ? n : 0
const list=v=>Array.isArray(v)?v:[]

export function captureView(doc,view,reader,mode) {
  const {anchor,head}=view.state.selection.main
  const top=mode==='read' ? doc.top : view.scrollDOM.scrollTop
  const readTop=mode==='read' ? reader.scrollTop : doc.readTop
  return {top,readTop,anchor,head,mode}
}

export function storeView(doc,view,reader,mode) {
  if (!doc || !view) return
  const data=captureView(doc,view,reader,mode)
  doc.top=data.top
  doc.readTop=data.readTop
  remember(key(doc.id),{
    ...data,length:doc.text.length,version:doc.version,
    headings:headingSnapshot(view.state),blocks:codeFolds(view.state),
    reader:[...(doc.closedHeadings||[])],code:[...(doc.closedBlocks||[])]
  })
}

export function readView(doc) {
  const data=preferences(key(doc.id),null)
  if (!data || typeof data!=='object') return
  if (data.version!==doc.version || data.length!==doc.text.length) {
    data.headings=data.blocks=data.reader=data.code=[]
  }
  doc.top=offset(Math.round(data.top))
  doc.readTop=offset(Math.round(data.readTop))
  doc.closedHeadings=new Set(list(data.reader))
  doc.closedBlocks=new Set(list(data.code))
  return data
}

export function restoreSelection(view,data,folds=false) {
  const clamp=n=>Math.min(offset(n),view.state.doc.length)
  view.dispatch({selection:{anchor:clamp(data.anchor),head:clamp(data.head)}})
  if (folds) {
    restoreHeadings(view,list(data.headings))
    restoreCodeFolds(view,list(data.blocks))
  }
}

export function forgetView(id) {
  try {localStorage.removeItem('moye-v1:'+key(id))} catch {}
}
