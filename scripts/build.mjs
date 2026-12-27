import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, relative, dirname, join } from 'node:path'

// Keep the single-file release reproducible across working trees with
// different line endings, including the CSS string used in HTML exports.
const read = async path => (await readFile(path, 'utf8')).replaceAll('\r\n','\n')
const bundle = await build({
  entryPoints: ['src/main.js'], bundle: true, write: false, minify: true,
  format: 'iife', target: ['chrome105', 'safari16'], metafile: true,
  loader: {'.svg':'dataurl'}, legalComments: 'inline',
  plugins:[{name:'inline-styles', setup(build) {
    build.onLoad({filter:/\.css$/},async ({path})=>({contents:await read(path),loader:'text'}))
  }}]
})

// Keep third-party notices inside the portable file, even when it travels alone.
const licenses = new Map([['moye','墨页 Moye\n' + await read('LICENSE')]])
for (const file of Object.keys(bundle.metafile.inputs)) {
  if (!file.startsWith('node_modules/')) continue
  let folder = dirname(file)
  while (folder.includes('node_modules')) {
    const pkg = await read(join(folder, 'package.json')).then(JSON.parse).catch(() => null)
    if (pkg?.name) {
      if (licenses.has(pkg.name)) break
      let notice
      for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE-MIT.txt']) {
        notice = await read(join(folder, name)).catch(() => '')
        if (notice) break
      }
      if (!notice) throw Error('Missing notice for ' + pkg.name)
      licenses.set(pkg.name, pkg.name + ' ' + pkg.version + '\n' + notice.trim())
      break
    }
    folder = dirname(folder)
  }
}
const css = (await Promise.all(['base','prose','live','workspace','completions','table','folding','pdf'].map(name => read('src/' + name + '.css')))).join('\n')
// Only bundle WOFF2. Keep the rules in a separate style element so static
// exports can include them when (and only when) they contain math.
const katex = 'node_modules/katex/'
const mathFonts = new Map()
const sheet = await read(katex + 'dist/katex.min.css')
for (const [, file] of sheet.matchAll(/url\((fonts\/[\w-]+\.woff2)\)/g)) {
  mathFonts.set(file, (await readFile(katex + 'dist/' + file)).toString('base64'))
}
const mathCss = '/*! ' + (await read(katex + 'LICENSE')) + ' */\n' +
  sheet.replace(/src:url\((fonts\/[\w-]+\.woff2)\)[^}]+/g, (_, file) =>
    'src:url(data:font/woff2;base64,' + mathFonts.get(file) + ') format("woff2")')
if (!mathFonts.size || mathCss.includes('url(fonts/')) throw Error('KaTeX font embedding failed')
const brandIcon = await read('desktop/icon.svg')
const html = (await read('src/index.html'))
  .replace('<!--styles-->', () => '<style id="katex-styles">' + mathCss + '</style>\n<style>\n' + css + '\n</style>')
  .replace('<!--icon-->', () => 'data:image/svg+xml;base64,' + Buffer.from(brandIcon).toString('base64'))
  .replace('<!--script-->', () => '<script>' + bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace('<!--notices-->', () => [...licenses.values()].join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;'))
const out = resolve(process.env.MOYE_OFFLINE_PATH || '墨页.html')
await mkdir(dirname(out),{recursive:true})
await writeFile(out, html)
await mkdir('dist',{recursive:true})
await writeFile('dist/index.html', html.replace("default-src 'none';", "default-src 'none'; connect-src 'self' ipc: http://ipc.localhost https://ipc.localhost;"))
console.log(relative('.', out), Math.round(Buffer.byteLength(html) / 1024) + ' KiB', licenses.size, 'bundled packages')
