import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { releaseNotes } from '../scripts/release-notes.mjs'

const log = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8')

function checkReleaseLinks(notes,previous,tag) {
  const repo = 'https://github.com/xu-mengnan/Moye/'
  assert.ok(notes.includes(repo+'blob/'+tag+'/docs/usage.md'))
  assert.ok(notes.includes(repo+'compare/'+previous+'...'+tag))
  const downloads = [...notes.matchAll(/\]\(([^)]+\/releases\/download\/[^)]+)\)/g)].map(match=>match[1])
  const expected = ['Moye-Windows-x64.zip','Moye-macOS-universal.zip','Moye-Offline.html','SHA256SUMS.txt']
  assert.deepEqual(downloads.sort(),expected.map(file=>repo+'releases/download/'+tag+'/'+file).sort())
  assert.doesNotMatch(notes, /\]\(docs\//)
}

test('release notes include only the requested version, with public links', () => {
  const notes = releaseNotes(log.replaceAll('\n','\r\n'), '0.3.0')
  assert.match(notes, /文件夹与标签页/)
  assert.match(notes, /\/blob\/v0\.3\.0\/使用说明\.txt/)
  assert.doesNotMatch(notes, /releases\/download\/v0\.2\.0\//)
  assert.match(releaseNotes(log, '0.2.0'), /打开与编辑/)
})

test('0.4.0 covers each user workflow and uses versioned links', () => {
  const notes = releaseNotes(log, '0.4.0')
  for (const name of ['可视化表格编辑','文件树管理','标题折叠','Markdown 语法补全'])
    assert.ok(notes.includes('### '+name))
  assert.ok(notes.includes('/blob/v0.4.0/docs/usage.md'))
  assert.doesNotMatch(notes, /releases\/download\/v0\.3\.0\//)
})

test('0.5.0 covers workspace, recovery and code workflows and links only its own downloads', () => {
  const notes = releaseNotes(log, '0.5.0')
  for (const name of ['全文搜索','跨文档跳转','图片检查与迁移','恢复工作状态','外部修改与冲突处理','代码块增强'])
    assert.ok(notes.includes('### '+name))
  checkReleaseLinks(notes,'v0.4.0','v0.5.0')
  assert.doesNotMatch(notes, /### 可视化表格编辑/)
})

test('0.6.0 documents the six menus, keyboard access and white quill icon with versioned links', () => {
  const notes = releaseNotes(log, '0.6.0')
  for (const term of ['文件','编辑','视图','搜索','工具','帮助','F10','白底','墨羽'])
    assert.ok(notes.includes(term), 'Missing release note for '+term)
  checkReleaseLinks(notes,'v0.5.0','v0.6.0')
})

test('0.7.0 covers opt-in saving, recovery and portable backup limits',()=>{
  const notes=releaseNotes(log,'0.7.0')
  for (const term of ['自动保存到原文件','默认关闭','历史版本对比','草稿备份与恢复','.moye.json','64 MiB'])
    assert.ok(notes.includes(term))
  checkReleaseLinks(notes,'v0.6.0','v0.7.0')
})

test('0.8.0 documents PDF controls, section operations, fixes and versioned downloads',()=>{
  const notes=releaseNotes(log,'0.8.0')
  for (const term of ['导出 PDF','PDF 书签','页边距','指定章节','大纲搜索与章节整理','四项修复','取消另存为','创建副本','手写锚点'])
    assert.ok(notes.includes(term))
  checkReleaseLinks(notes,'v0.7.0','v0.8.0')
})

test('0.9.0 covers Markdown migration, link maintenance, quick navigation and versioned downloads',()=>{
  const notes=releaseNotes(log,'0.9.0')
  for (const term of ['Markdown 打包迁移','.assets','缺图','文档链接自动维护','预览','检查文档链接',
    '快速打开与最近编辑位置','固定文档','资源管理器','访达','Shift + Backspace'])
    assert.ok(notes.includes(term),'Missing release note for '+term)
  checkReleaseLinks(notes,'v0.8.0','v0.9.0')
})

test('do not publish missing, duplicate, incomplete or stale release notes', () => {
  assert.throws(() => releaseNotes(log, '9999.0.0'))
  assert.throws(() => releaseNotes(log + '\n' + log, '0.3.0'))
  assert.throws(() => releaseNotes(log.replaceAll('### 升级与兼容性','### 待填写'), '0.3.0'))
  assert.throws(() => releaseNotes(log.replaceAll('/download/v0.3.0/', '/download/v0.2.0/'), '0.3.0'))
})
