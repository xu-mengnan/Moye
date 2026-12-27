import {characters,glyphPainter} from './fonts.js'

const encode=text=>new TextEncoder().encode(text)
const hex=(n,pad=2)=>n.toString(16).padStart(pad,'0')
const num=n=>{
  if (!Number.isFinite(n)) throw Error('无法定位 PDF 内容，请检查页面尺寸')
  return String(Math.round(n*1000)/1000)
}
function unicode(text,bom=true) {
  let result=bom?'feff':''
  for(let i=0;i<text.length;i++) result+=hex(text.charCodeAt(i),4)
  return '<'+result+'>'
}
function rgb(color) {
  return [1,3,5].map(i=>num(parseInt(color.slice(i,i+2),16)/255)).join(' ')
}
const ref=id=>id+' 0 R'
function pdfFile() {
  const objects=[null]
  let size=0
  const reserve=()=>objects.push(null)-1
  function put(id,value) {
    const parts=Array.isArray(value)?value:[encode(value)]
    objects[id]=parts
    for (const bytes of parts) size+=bytes.length
    if (size>96*1024*1024) throw Error('PDF 超过 96 MiB，请压缩大图或分篇导出')
    return ref(id)
  }
  const add=value=>put(reserve(),value)
  async function stream(value,attrs='',compress=true) {
    let bytes=typeof value==='string'?encode(value):value
    if (compress && bytes.length>300 && typeof CompressionStream!=='undefined') {
      const compressed=new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
      const packed=new Uint8Array(await new Response(compressed).arrayBuffer())
      if (packed.length<bytes.length) {bytes=packed;attrs+=' /Filter /FlateDecode'}
    }
    return add([encode('<< '+attrs+' /Length '+bytes.length+' >>\nstream\n'),bytes,encode('\nendstream')])
  }
  function finish(root,info) {
    const output=[],offsets=['0000000000 65535 f \n']
    let position=0
    const append=bytes=>{output.push(bytes);position+=bytes.length}
    const write=text=>append(encode(text))
    write('%PDF-1.7\n%墨页\n')
    for(let id=1;id<objects.length;id++) {
      offsets.push(String(position).padStart(10,'0')+' 00000 n \n')
      write(id+' 0 obj\n')
      objects[id].forEach(append)
      write('\nendobj\n')
    }
    const xref=position
    write('xref\n0 '+objects.length+'\n'+offsets.join(''))
    write('trailer\n<< /Size '+objects.length+' /Root '+root+' /Info '+info+' >>\nstartxref\n'+xref+'\n%%EOF\n')
    if (position>96*1024*1024) throw Error('PDF 超过 96 MiB，请分篇导出')
    return new Blob(output,{type:'application/pdf'})
  }
  return {reserve,put,add,stream,finish}
}

// Type 3 glyph programs and per-font ToUnicode CMaps (PDF 1.7, §§5.5.4,
// 5.9.2). Keep the actual text selectable, including supplementary characters.
function cmap(font) {
  const lines=['/CIDInit /ProcSet findresource begin','12 dict begin','begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Moye'+font.name+' def','/CMapType 2 def','1 begincodespacerange','<00> <ff>','endcodespacerange']
  for(let i=0;i<font.chars.length;i+=100) {
    const rows=font.chars.slice(i,i+100)
    lines.push(rows.length+' beginbfchar')
    for(const g of rows) lines.push('<'+g.code+'> '+unicode(g.char,false))
    lines.push('endbfchar')
  }
  return lines.concat('endcmap','CMapName currentdict /CMap defineresource pop','end','end').join('\n')
}

function fontSet(file,metrics) {
  const fonts=[], assigned=new Map()
  function get(face,char) {
    const glyph=metrics.glyph(face,char)
    let g=assigned.get(glyph)
    if (g) return g
    let font=fonts.at(-1)
    if (!font || font.chars.length===255) {
      font={id:file.reserve(),name:'F'+(fonts.length+1),chars:[]}
      fonts.push(font)
    }
    g={...glyph,font,code:hex(font.chars.length+1)}
    assigned.set(glyph,g)
    font.chars.push(g)
    return g
  }
  function text(item,resources,height) {
    let prev, codes='', command=''
    for (const char of characters(item.text)) {
      const {font,code}=get(item.face,char)
      if (prev!==font) {
        if (prev) command+=codes+'> Tj '
        command+='/'+font.name+' '+num(item.size)+' Tf <'
        codes=''
        resources.add(font)
        prev=font
      }
      codes+=code
    }
    if (!prev) return ''
    return 'BT '+rgb(item.color)+' rg 1 0 0 1 '+num(item.x)+' '+num(height-item.y)+' Tm '+command+codes+'> Tj ET'
  }
  async function embed(tick) {
    const paint=glyphPainter()
    let count=0
    for (const font of fonts) {
      const names=[],procs=[],widths=[],objects=[],box=[0,0,0,0]
      for (const glyph of font.chars) {
        const {bounds,commands,color}=paint(glyph)
        const name='/g'+glyph.code
        names.push(name)
        if (color) {
          const attrs='/Type /XObject /Subtype /Image /BitsPerComponent 8 /Width '+color.w+' /Height '+color.h
          const mask=await file.stream(color.alpha,attrs+' /ColorSpace /DeviceGray')
          const image=await file.stream(color.rgb,attrs+' /ColorSpace /DeviceRGB /SMask '+mask)
          const [x,y,r,t]=bounds
          objects.push(name+' '+image)
          procs.push(name+' '+await file.stream(glyph.width+' 0 d0 q '+(r-x)+' 0 0 '+(t-y)+' '+x+' '+y+' cm '+name+' Do Q'))
        } else procs.push(name+' '+await file.stream(commands))
        widths.push(glyph.width)
        bounds.forEach((value,k)=>box[k]=k<2?Math.min(box[k],value):Math.max(box[k],value))
        await tick(++count,assigned.size)
      }
      const toUnicode=await file.stream(cmap(font))
      file.put(font.id,'<< /Type /Font /Subtype /Type3 /Name /'+font.name+
        ' /FontMatrix [0.001 0 0 0.001 0 0] /FontBBox ['+box.join(' ')+'] /FirstChar 1 /LastChar '+widths.length+
        ' /Widths ['+widths.join(' ')+'] /Encoding << /Type /Encoding /Differences [1 '+names.join(' ')+'] >>'+
        ' /CharProcs << '+procs.join(' ')+' >> /Resources << /XObject << '+objects.join(' ')+' >> >> /ToUnicode '+toUnicode+' >>')
    }
  }
  return {text,embed}
}

export function outlineTree(headings) {
  const root={children:[],level:0,count:0}
  const stack=[root]
  for (const h of headings) {
    while(stack.length>1 && stack.at(-1).level>=h.level) stack.pop()
    const item={...h,children:[],count:0}
    for (const ancestor of stack) ancestor.count++
    stack.at(-1).children.push(item)
    stack.push(item)
  }
  return root
}

function bookmarks(file,headings,destination) {
  if (!headings.length) return ''
  const root=outlineTree(headings)
  root.id=file.reserve()
  function build(node,parent,prev,next) {
    const children=node.children
    for(const child of children) child.id=file.reserve()
    const edges=children.length?' /First '+ref(children[0].id)+' /Last '+ref(children.at(-1).id)+' /Count '+node.count:''
    const data=!parent?'/Type /Outlines':'/Title '+unicode(node.title)+' /Parent '+ref(parent.id)+
      (prev?' /Prev '+ref(prev.id):'')+(next?' /Next '+ref(next.id):'')+' /Dest '+destination(node)
    file.put(node.id,'<< '+data+edges+' >>')
    children.forEach((child,i)=>build(child,node,children[i-1],children[i+1]))
  }
  build(root)
  return ' /Outlines '+ref(root.id)+' /PageMode /UseOutlines'
}

function annotation(file,item,height,targets,destination) {
  const {x,y,w,h,link}=item
  let action
  if (link.startsWith('#')) {
    let name
    try {name=decodeURIComponent(link.slice(1))} catch {return}
    const target=targets.get(name)
    if (!target) return
    action='/Dest '+destination(target)
  } else if (/^(?:https?:\/\/|mailto:)/i.test(link)) {
    let url
    try {url=new URL(link).href} catch {return}
    action='/A << /S /URI /URI <'+Array.from(encode(url),b=>hex(b)).join('')+'> >>'
  } else return
  return file.add('<< /Type /Annot /Subtype /Link /Rect ['+
    [x,height-y-h,x+w,height-y].map(num).join(' ')+'] /Border [0 0 0] '+action+' >>')
}

export async function encodePDF(layout,metrics,tick=async()=>{}) {
  const {pages,width,height,title,headings,targets,outline}=layout
  const file=pdfFile(),fonts=fontSet(file,metrics),images=new Map()
  const parent=file.reserve(),ids=pages.map(()=>file.reserve())
  const destination=target=>'['+ref(ids[target.page])+' /XYZ 0 '+num(Math.min(height,height-target.y+14))+' null]'
  for(const [i,page] of pages.entries()) {
    const commands=[],links=[],faces=new Set(),used=new Set()
    for (const item of page) {
      const {type,x,y,w,h,color}=item
      if (type==='text') commands.push(fonts.text(item,faces,height))
      else if (type==='rect') commands.push(rgb(color)+' rg '+[x,height-y-h,w,h].map(num).join(' ')+' re f')
      else if (type==='image') {
        const src=item.src
        let img=images.get(src)
        if (!img) {
          const attrs='/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 /Width '+
            src.width+' /Height '+src.height+(src.jpeg?' /Filter /DCTDecode':'')
          img={name:'I'+(images.size+1),ref:await file.stream(src.bytes,attrs,!src.jpeg)}
          images.set(src,img)
        }
        used.add(img)
        commands.push('q '+num(w)+' 0 0 '+num(h)+' '+num(x)+' '+num(height-y-h)+' cm /'+img.name+' Do Q')
      } else if(type==='link') {
        const link=annotation(file,item,height,targets,destination)
        if (link) links.push(link)
      }
    }
    const contents=await file.stream(commands.join('\n'))
    const resources='/Font << '+Array.from(faces,f=>'/'+f.name+' '+ref(f.id)).join(' ')+' >> /XObject << '+
      Array.from(used,img=>'/'+img.name+' '+img.ref).join(' ')+' >>'
    file.put(ids[i],'<< /Type /Page /Parent '+ref(parent)+' /MediaBox [0 0 '+num(width)+' '+num(height)+
      '] /Resources << '+resources+' >> /Contents '+contents+(links.length?' /Annots ['+links.join(' ')+']':'')+' >>')
    await tick(i+1,pages.length,'正在写入页面')
  }
  await fonts.embed((n,total)=>tick(n,total,'正在嵌入文字'))
  const tree=file.put(parent,'<< /Type /Pages /Count '+ids.length+' /Kids ['+ids.map(ref).join(' ')+'] >>')
  const navigation=outline?bookmarks(file,headings,destination):''
  const catalog=file.add('<< /Type /Catalog /Lang (zh-CN) /Pages '+tree+navigation+' >>')
  const info=file.add('<< /Title '+unicode(title)+' /Creator '+unicode('墨页 Moye')+' >>')
  return file.finish(catalog,info)
}
