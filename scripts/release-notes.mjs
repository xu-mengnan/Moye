import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export function releaseNotes(markdown, version) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('无效的版本号')
  const blocks = markdown.replaceAll('\r\n', '\n').split(/^## /m).slice(1)
  const tag = 'v' + version
  const matches = blocks.filter(block => block.startsWith('[' + tag + ']('))
  if (matches.length !== 1) throw Error('CHANGELOG.md 必须恰有一条 ' + tag + ' 的记录')
  const [header, ...lines] = matches[0].split('\n')
  if (!header.includes('/releases/tag/' + tag + ')') || !/ · \d{4}-\d{2}-\d{2}$/.test(header))
    throw Error('请核对发行链接和日期')
  const body = lines.join('\n').trim()
  const [summary, ...sections] = body.split(/^### /m)
  const titles = sections.map(section => section.split('\n', 1)[0].trim())
  const required = ['升级与兼容性', '下载与安装']
  if (!summary || sections.some(section => !section.split('\n').slice(1).join('').trim()) ||
      !required.every(title => titles.includes(title)) ||
      !titles.some(title => !required.includes(title)) || /待填写|待补充|\bTODO\b/i.test(body))
    throw Error('请写明版本概述、具体功能或修复、升级与兼容性及下载与安装，不能保留空节或占位符')
  const files = ['Moye-Windows-x64.zip', 'Moye-macOS-universal.zip', 'Moye-Offline.html', 'SHA256SUMS.txt']
  for (const file of files) {
    if (!body.includes('/releases/download/' + tag + '/' + file + ')'))
      throw Error('缺少当前版本的下载链接 ' + file)
  }
  // A local changelog link must also work outside the repository on Releases.
  const guide = version === '0.3.0' ? '使用说明.txt' : 'docs/usage.md'
  return body.replaceAll('](docs/usage.md)', '](https://github.com/xu-mengnan/Moye/blob/' + tag + '/' + guide + ')')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const read = path => readFileSync(new URL('../' + path, import.meta.url),'utf8')
  const version = JSON.parse(read('package.json')).version
  process.stdout.write(releaseNotes(read('CHANGELOG.md'), version) + '\n')
}
