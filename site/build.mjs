import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises'
const out='output/pages'
const {version}=JSON.parse(await readFile('package.json','utf8'))
await mkdir(out+'/editor',{recursive:true})
for (const [from,to] of [
  [process.env.MOYE_OFFLINE_PATH || '墨页.html','editor/index.html'],['docs/images/day.png','day.png'],['docs/images/night.png','night.png'],
  ['docs/images/pdf.png','pdf.png'],['docs/images/outline.png','outline.png'],
  ['docs/images/quick.png','quick.png'],['docs/images/bundle.png','bundle.png'],['docs/images/link-review.png','link-review.png'],
  ['docs/images/table.png','table.png'],['docs/images/tech.png','tech.png'],['src/mountains.svg','mountains.svg'],['desktop/icon.svg','icon.svg'],
  ['site/style.css','style.css'],['LICENSE','LICENSE.txt']
]) await copyFile(from,out+'/'+to)
await writeFile(out+'/index.html',(await readFile('site/index.html','utf8')).replaceAll('{{version}}',version))
console.log('Moye v'+version+' · '+out)
