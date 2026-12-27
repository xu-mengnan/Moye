import {planReferences} from './asset-moves.js'
import {escapeHtml as esc} from './markdown.js'

export function issueList(errors) {
  if (!errors.length) return ''
  return '<details class="scan-errors"><summary>查看 '+errors.length+' 项未检查或未更新的内容</summary><pre>'+
    errors.map(e=>esc(e.path)+' · '+esc(e.reason)).join('\n')+'</pre></details>'
}

export async function reviewMove(options,modal,toast) {
  let waiting,label,cancelled=false
  const timer=setTimeout(()=>{
    if(document.querySelector('dialog[open]')) {cancelled=true;return}
    waiting=modal('检查文档链接和图片',
      '<p id="move-progress" role="status">正在扫描当前文件夹…</p>'+
      '<small>停止后取消本次文件操作，文档位置和内容保持不变。</small>'+
      '<footer><button type="submit" class="secondary">停止检查</button></footer>')
    label=document.querySelector('#move-progress')
  },280)
  let plan
  try {
    plan=await planReferences({...options,
      stopped:()=>cancelled || (label && !label.closest('dialog[open]')),
      progress:stats=>{if(label) label.textContent='已检查 '+stats.files+' 篇文稿…'}
    })
  } finally {
    clearTimeout(timer)
    label?.closest('dialog[open]')?.close()
    await waiting
  }
  const {stats,jobs}=plan
  if (stats.stopped) {toast('已停止检查，未更改文件');return null}
  if (!jobs.length && !stats.limited && !stats.errors.length) return plan
  const verb=options.rename?'重命名':'移动'
  const summary='已检查 '+stats.files+' 篇文稿，'+jobs.length+' 篇需要调整。'+
    (stats.limited?'达到 5,000 个条目的检查上限，其余文件请手动核对。':'')
  const pending=modal(verb+'前预览',
    '<div id="move-review"><div class="move-destination"><span>'+esc(options.old)+'</span><b>→</b><span>'+esc(options.target)+'</span></div>'+
    '<p>'+summary+'</p>'+issueList(stats.errors)+
    (jobs.length?'<label class="select-files"><input type="checkbox" checked>全选 <span></span></label>'+
      '<div class="reference-rows"></div><div class="reference-pages"></div>':'')+
    '<small>仅修改勾选文稿中的链接和图片路径。磁盘与未保存的草稿分别处理，其他编辑内容不会随此次操作写入磁盘。</small>'+
    (jobs.length?'<button class="secondary skip-update" type="submit" value="skip">仅'+verb+'，不更新路径</button>':'')+'</div>',
    jobs.length?verb+'并更新路径':'继续'+verb)
  const selected=new Set(jobs)
  if(jobs.length) {
    const panel=document.querySelector('#move-review')
    const list=panel.querySelector('.reference-rows'),nav=panel.querySelector('.reference-pages')
    const all=panel.querySelector('.select-files input')
    const submit=panel.closest('form').querySelector('footer .primary')
    let first=0
    function count() {
      panel.querySelector('.select-files span').textContent='已选 '+selected.size+' / '+jobs.length+' 篇'
      all.indeterminate=!!selected.size && selected.size!==jobs.length
      all.checked=selected.size===jobs.length
      submit.disabled=!selected.size
    }
    function show(offset) {
      first=offset
      list.replaceChildren()
      nav.replaceChildren()
      for (const job of jobs.slice(offset,offset+30)) {
        const group=document.createElement('section')
        const label=document.createElement('label'),check=document.createElement('input')
        check.type='checkbox'
        check.checked=selected.has(job)
        check.onchange=()=>{
          if(check.checked) selected.add(job)
          else selected.delete(job)
          count()
        }
        label.append(check,job.relative+' · '+job.rows.length+' 处')
        group.append(label)
        let n=0
        function append() {
          const end=Math.min(n+20,job.rows.length)
          for(;n<end;n++) {
            const row=job.rows[n],detail=document.createElement('div')
            detail.innerHTML='<span>'+(row.draft?'草稿':'原文')+' · 第 '+row.line+' 行 · '+row.kind+'</span>'+
              '<del>'+esc(row.before)+'</del><ins>'+esc(row.after)+'</ins>'
            group.append(detail)
          }
          if(n<job.rows.length) {
            const button=document.createElement('button')
            button.type='button'
            button.textContent='继续查看剩余 '+(job.rows.length-n)+' 处'
            button.onclick=()=>{button.remove();append()}
            group.append(button)
          }
        }
        append()
        list.append(group)
      }
      for (const [start,text] of [[offset-30,'上一页'],[offset+30,'下一页']]) {
        if(start<0 || start>=jobs.length) continue
        const button=document.createElement('button')
        button.type='button'
        button.textContent=text
        button.onclick=()=>show(start)
        nav.append(button)
      }
      list.scrollTop=0
      count()
    }
    all.onchange=()=>{
      selected.clear()
      if(all.checked) jobs.forEach(j=>selected.add(j))
      show(first)
    }
    show(0)
  }
  const choice=await pending
  if (!choice) return null
  return {...plan,jobs:choice.choice==='skip'?[]:[...selected]}
}
