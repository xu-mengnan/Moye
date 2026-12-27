// Shared, read-only traversal for filename search, link inspection and move
// previews. Keep native workspace ids and browser handles scoped to one root.
export async function walkWorkspace({root,entries,visit,limit=50000,stopped=()=>false,progress=()=>{}}) {
  const result={count:0,files:0,limited:false,stopped:false,errors:[]}
  const queue=[root]
  const signal={get aborted(){return stopped()}}
  let stamp=performance.now()
  outer:for(let i=0;i<queue.length;i++) {
    if (stopped()) break
    const folder=queue[i]
    let children
    try {children=await entries(folder,signal)}
    catch (err) {
      result.errors.push({path:folder.relative || root.name || '根目录',reason:err.message || '目录不可读'})
      continue
    }
    for(const item of children) {
      if (stopped()) break outer
      if (result.count>=limit) {result.limited=true;break outer}
      result.count++
      if(!item.name || /^\.|[\\/:\x00-\x1f]/.test(item.name)) continue
      const relative=folder.relative?folder.relative+'/'+item.name:item.name
      const child={...item,id:root.id,relative}
      if(item.directory) queue.push(child)
      else {
        result.files++
        try {await visit(child)}
        catch(err) {result.errors.push({path:relative,reason:err.message || '文件不可读'})}
      }
      if (performance.now()-stamp>24) {
        progress(result)
        await new Promise(resolve=>setTimeout(resolve,0))
        stamp=performance.now()
      }
    }
    queue[i]=null
  }
  result.stopped=stopped()
  return result
}
