import assert from 'node:assert/strict'

// Native dialogs and files use disposable in-memory fixtures. The real menu,
// tree, save pipeline, draft database and CodeMirror instance remain active.
export default async function treeSmoke(page) {
  const button=(name,parent=page)=>parent.getByRole('button',{name,exact:true})
  const entry=relative=>page.locator('[data-entry="'+relative+'"]')
  const choose=label=>page.locator('#menu').getByRole('menuitem',{name:label,exact:true}).click()
  const operate=async(relative,label)=>{
    if (relative) await entry(relative).locator('.tree-actions').click()
    else await button('新建文件或文件夹').click()
    await choose(label)
  }
  const dialog=page.locator('#dialog')
  async function name(value) {
    await dialog.locator('[name=name]').fill(value)
    await dialog.locator('footer .primary').click()
    await dialog.waitFor({state:'hidden'})
  }
  await page.evaluate(()=>{
    function directory(name) {
      const children=[]
      return {
        name,kind:'directory',
        async requestPermission(){return 'granted'},
        async *values(){yield* children},
        async getDirectoryHandle(name) {const child=directory(name);children.push(child);return child},
        async getFileHandle(name) {
          const child={name,kind:'file',getFile:async()=>new File([''],name,{type:'text/markdown'})}
          children.push(child)
          return child
        }
      }
    }
    window.showDirectoryPicker=async()=>directory('浏览器写作')
  })
  await button('打开文件夹').click()
  await operate('','新建文件夹')
  await name('日记')
  await operate('日记','新建文件')
  await name('示例')
  await entry('日记/示例.md').waitFor()
  await page.locator('#filename').filter({hasText:'示例.md'}).waitFor()
  await operate('日记','新建文件')
  await name('示例.MD')
  await page.locator('#toast').filter({hasText:'同名'}).waitFor()
  await operate('日记/示例.md','移动到…')
  await page.locator('#toast').filter({hasText:'桌面版'}).waitFor()

  await page.addInitScript(()=>{
    const root='D:\\笔记\\'
    const files=new Map([['归档',true],['资料',true],['草案.md',false]])
    window.__TAURI__={core:{invoke:async(command,args={})=>{
      switch (command) {
        case 'open_workspace': return [1,'笔记',root.slice(0,-1)]
        case 'workspace_text': return ''
        case 'workspace_entries': {
          const prefix=args.relative?args.relative+'/':''
          return [...files.entries()].filter(([path])=>path.startsWith(prefix)&&!path.slice(prefix.length).includes('/'))
            .map(([path,directory])=>({name:path.slice(prefix.length),directory}))
        }
        case 'workspace_create': files.set(args.relative,args.directory);return
        case 'workspace_open': return root+args.relative.replaceAll('/','\\')
        case 'workspace_move': {
          const {from,to}=args
          if (files.has(to)) throw Error('已有同名文件或文件夹')
          for (const [path,directory] of [...files]) {
            if (path!==from && !path.startsWith(from+'/')) continue
            files.delete(path)
            files.set(to+path.slice(from.length),directory)
          }
          return [from,to].map(path=>root+path.replaceAll('/','\\'))
        }
        case 'read_doc':return {name:args.path.split('\\').pop(),path:args.path,text:'',version:'old'}
        case 'save_doc':
          window.saved=args
          return {name:args.path.split('\\').pop(),path:args.path,text:args.text,version:'updated'}
        default:return []
      }
    }}}
  })
  await page.reload()
  await button('打开文件夹').click()
  await operate('','新建文件夹')
  await name('随手记')
  await operate('随手记','新建文件')
  await name('散步')
  await entry('随手记/散步.md').waitFor()
  await page.locator('#filename').filter({hasText:'散步.md'}).waitFor()
  await page.locator('.cm-content').focus()
  await page.keyboard.insertText('未存的内容')
  await entry('随手记/散步.md').click({button:'right'})
  await choose('重命名')
  await name('公园.md')
  await entry('随手记/公园.md').waitFor()
  await operate('随手记','重命名')
  await name('出游')
  await entry('出游/公园.md').waitFor()
  await operate('出游','移动到…')
  const folders=dialog.locator('.tree-folders')
  await button('归档',folders).waitFor()
  assert.equal(await button('出游',folders).count(),0)
  await button('归档',folders).click()
  await button('移动到这里',dialog).click()
  await entry('归档/出游/公园.md').waitFor()
  await operate('归档/出游/公园.md','移动到…')
  await button('资料',folders).click()
  await button('移动到这里',dialog).click()
  await entry('资料/公园.md').waitFor()
  assert.match(await page.locator('.cm-content').innerText(),/未存的内容/)
  await page.locator('.operations [data-action="save"]').click()
  await page.waitForFunction(()=>!!window.saved)
  const saved=await page.evaluate(()=>window.saved)
  assert.equal(saved.path,'D:\\笔记\\资料\\公园.md')
  assert.equal(saved.text,'未存的内容')
  assert.equal(saved.version,'old')
  assert.equal(await entry('资料/公园.md').locator('[aria-current="true"]').count(),1)
}
