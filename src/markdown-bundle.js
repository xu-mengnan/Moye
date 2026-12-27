import {zipSync,strToU8} from 'fflate'
import {unescapeAll} from 'markdown-it/lib/common/utils.mjs'
import {images} from './asset-references.js'
import {quote,rewrite} from './asset-moves.js'
import {coverURI,encodeDocument,imageData} from './markdown.js'

const maxBytes=96*1024*1024
const large='打包内容超过 96 MiB，请压缩图片或分篇导出'
const types={png:'png',jpg:'jpg',jpeg:'jpg',jfif:'jpg',webp:'webp',avif:'avif',gif:'gif'}

// The ZIP names are plain UTF-8. Percent-escape only the URLs in Markdown.
function safeComponent(value,fallback) {
  let text=value.normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g,'-')
    .trim().replace(/^[. ]+|[. ]+$/g,'')
  if (/^(?:aux|prn|con|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i.test(text))
    text='_'+text
  let length=0,result=''
  for(const char of text) {
    length+=strToU8(char).length
    if(length>95) break
    result+=char
  }
  return result.trimEnd().replace(/\.+$/,'') || fallback
}

export function bundleTitle(name) {
  return safeComponent(name.replace(/\.(md|markdown|mdown|mkd|mdx|txt)$/i,''),'未命名')
}

export function fromDataURL(url) {
  if (!imageData.test(url)) throw Error('图片格式不支持')
  const comma=url.indexOf(',')
  const extension=types[url.slice(11,url.indexOf(';')).toLowerCase()]
  if (url.length-comma-1>Math.ceil(16*1024*1024/3)*4) throw Error('图片超过 16 MiB')
  const raw=atob(url.slice(comma+1))
  const bytes=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i)
  return {bytes,extension}
}

export async function fileImage(file) {
  if (!file) throw Error('找不到图片或还未关联文件夹')
  if (file.size>16*1024*1024) throw Error('图片超过 16 MiB')
  const ext=file.name.split('.').at(-1).toLowerCase()
  const extension=Object.hasOwn(types,ext) && types[ext]
  if (!extension) throw Error('图片格式不支持')
  return {bytes:new Uint8Array(await file.arrayBuffer()),extension}
}

async function checkPicture(bytes,extension) {
  if (!bytes.length || !extension) throw Error('不是有效的图片')
  if (bytes.length>16*1024*1024) throw Error('图片超过 16 MiB')
  if (typeof Image==='undefined') return
  const img=new Image()
  const url=URL.createObjectURL(new Blob([bytes],{type:'image/'+(extension==='jpg'?'jpeg':extension)}))
  try {
    img.src=url
    await img.decode()
    if (!img.naturalWidth || !img.naturalHeight) throw Error()
  } catch {throw Error('图片损坏或当前环境不支持')}
  finally {URL.revokeObjectURL(url)}
}

async function imageKey(bytes) {
  if (!globalThis.crypto?.subtle) return null
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash)).join('.')
}

export async function planBundle(doc,{read,cover,progress=async()=>{}}) {
  const title=bundleTitle(doc.name),folder=title+'.assets'
  const edits=[],assets=[],missing=[],seen=new Map(),names=new Set(),byContent=new Map()
  const refs=images(doc.text)
  let size=0,remote=0,embedded=0,retained=0,updated=0
  for(const [i,item] of refs.entries()) {
    await progress(i,refs.length)
    const url=unescapeAll(item.url)
    if (/^(?:https?:|\/\/)/i.test(url)) {remote++;continue}
    const data=imageData.test(url)
    if (url!==coverURI && !data && !item.relative) {
      if (/^data:/i.test(url)) retained++
      else missing.push({source:url.slice(0,220),why:'请使用相对路径'})
      continue
    }
    const key=item.relative?'file:'+item.relative:url
    if (!seen.has(key)) {
      const source=item.relative || (data?'嵌入图片 '+(++embedded):'示例封面')
      let picture
      try {
        picture=data?fromDataURL(url):url===coverURI?fromDataURL(await cover()):await read(item.relative,url)
        await checkPicture(picture.bytes,picture.extension)
      } catch(err) {
        if (err.name==='AbortError') throw err
        missing.push({source,why:err.message || '无法读取'})
        seen.set(key,null)
        continue
      }
      const {bytes,extension}=picture
      const digest=await imageKey(bytes)
      // A local WebView may lack SubtleCrypto. Still deduplicate equal
      // content and keep different pictures with identical sizes separate.
      let asset=digest?byContent.get(digest):assets.find(a=>
        a.bytes.length===bytes.length && bytes.every((b,i)=>a.bytes[i]===b))
      if (!asset) {
        size+=bytes.length
        if (size>maxBytes) throw Error(large)
        const original=item.relative?.split('/').at(-1)?.replace(/\.[^.]*$/,'') || (data?'图片-'+embedded:'封面')
        const stem=safeComponent(original,'图片')
        let filename=stem+'.'+extension,n=2
        while(names.has(filename.toLowerCase())) filename=stem+'-'+(n++)+'.'+extension
        names.add(filename.toLowerCase())
        asset={bytes,path:folder+'/'+filename,url:'./'+quote(folder)+'/'+quote(filename),sources:[]}
        assets.push(asset)
        if (digest) byContent.set(digest,asset)
      }
      asset.sources.push(source)
      seen.set(key,asset)
    }
    const target=seen.get(key)
    if (!target) continue
    updated++
    edits.push({from:item.from,to:item.from+item.part.length,insert:target.url})
  }
  // Preserve BOM and even mixed line endings in an unchanged open file.
  const raw=doc.raw!=null && doc.raw.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n')===doc.text
    ? doc.raw : encodeDocument(doc)
  const markdown=strToU8(rewrite(raw,edits,true))
  size+=markdown.length
  if (size>maxBytes || assets.length>65533) throw Error(large)
  return {title,markdown,assets,missing,remote,retained,updated,size}
}

export function archiveBytes(plan) {
  const files=Object.create(null)
  files[plan.title+'.md']=[plan.markdown,{level:6}]
  // PNG, JPEG and other supported formats are already compressed.
  for(const asset of plan.assets) files[asset.path]=[asset.bytes,{level:0}]
  const result=zipSync(files)
  if (result.length>maxBytes) throw Error(large)
  return result
}
