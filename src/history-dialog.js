import {compareLines,showChanges,pagedText} from './comparison.js'
import {escapeHtml as esc} from './markdown.js'
import {$,modal} from './ui.js'

export async function chooseRevision(doc,rows,archive,enabled) {
  const snapshot=doc.text
  const date=t=>new Date(t).toLocaleString('zh-CN',{hour12:false})
  const choices=rows.map(row=>'<option value="'+row.key+'">'+date(row.time)+' · '+esc(row.reason)+' · '+Math.ceil(row.size/1024)+' KB</option>').join('')
  const pending=modal('历史版本',
    '<p>'+esc(doc.name)+' · '+rows.length+' 个版本</p>'+
    (rows.length?'<select aria-label="选择版本" name="version" id="revision">'+choices+'</select>'+
      '<div class="revision-tools"><div class="modes" role="group" aria-label="版本视图">'+
      '<button type="button" id="view-version" aria-pressed="true">版本预览</button>'+
      '<button type="button" id="diff-version" aria-pressed="false">对比当前</button></div>'+
      '<span id="diff-summary" role="status"></span></div>'+
      '<pre id="preview" tabindex="0"></pre><div id="comparison" hidden></div>'+
      '<small class="option-help">只恢复到编辑区，可撤销。自动保存会暂停，请检查后手动保存。</small>':
      '<p>还没有历史版本。'+(enabled?'编辑或保存后会自动记录。':'可在设置中开启记录。')+'</p>')+
    '<details class="history-options"><summary>管理历史记录</summary>'+
    '<small class="option-help">每篇最多 20 版，共 100 MiB。仅在本机保存文本，不备份外部图片。</small>'+
    (rows.length?'<button type="button" value="clear" class="erase-history">清除此文档的历史</button>':'')+
    '<button type="button" value="clear-all" class="erase-history">清除全部文档历史</button></details>',
    rows.length?'恢复到编辑区':'关闭')
  let clearing
  for (const button of document.querySelectorAll('.history-options button')) {
    button.onclick=()=>{clearing={choice:button.value};$('#dialog').close()}
  }
  if (!rows.length) {await pending;return clearing}
  const select=$('#revision'), primary=$('#dialog .primary'), summary=$('#diff-summary')
  const preview=$('#preview'), panel=$('#comparison')
  let item,diff,selected,comparing=false,sequence=0
  function refresh() {
    const count=selected?.size || 0
    primary.disabled=!item || item.text===snapshot || (comparing && !count)
    primary.textContent=comparing?'恢复所选'+(count?'（'+count+'）':''):'恢复到编辑区'
    summary.textContent=!item?'':item.text===snapshot?'与编辑区一致':
      comparing?'共 '+diff.changes.length+' 处不同，已选 '+count+' 处':''
  }
  function view(compare) {
    comparing=compare
    $('#diff-version').setAttribute('aria-pressed',compare)
    $('#view-version').setAttribute('aria-pressed',!compare)
    panel.hidden=!compare
    preview.hidden=compare
    if (compare && item && !diff) {
      diff=compareLines(snapshot,item.text)
      selected=showChanges(panel,diff,'历史版本',refresh)
      if (!diff.changes.length) panel.textContent='当前内容与此版本完全相同。'
    }
    refresh()
  }
  $('#view-version').onclick=()=>view(false)
  $('#diff-version').onclick=()=>view(true)
  select.onchange=async()=>{
    const seq=++sequence
    item=diff=selected=null
    panel.replaceChildren()
    preview.replaceChildren()
    preview.scrollTop=0
    refresh()
    summary.textContent='正在读取…'
    const loaded=await archive.read(+select.value).catch(()=>null)
    if (seq!==sequence || !select.isConnected || !$('#dialog').open) return
    if (!loaded) {summary.textContent='版本已失效，请重新打开';return}
    item=loaded
    pagedText(preview,item.text || '（空文档）')
    view(comparing)
  }
  select.onchange()
  const result=await pending
  if (!result) return clearing
  if (!item || primary.disabled) return
  if (!comparing) return {text:item.text,refs:item.refs,snapshot}
  const text=diff.merge(selected)
  const first=diff.changes.find((_,i)=>selected.has(i))
  // The prefix before the first accepted change is still the editor's text.
  const caret=Math.min(text.length,diff.a.slice(0,first.from).reduce((n,line)=>n+line.length+1,0))
  // A partial merge can retain pending embedded images from either version.
  const refs=selected.size===diff.changes.length?item.refs:combinedRefs(doc.photoRefs,item.refs)
  return {text,caret,refs,snapshot}
}

function combinedRefs(current=[],previous=[]) {
  const counts=new Map()
  for (const ref of current) counts.set(ref,(counts.get(ref)||0)+1)
  const result=[...current]
  for (const ref of previous) {
    if (counts.get(ref)) counts.set(ref,counts.get(ref)-1)
    else result.push(ref)
  }
  return result
}
