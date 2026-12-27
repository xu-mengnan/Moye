#!/bin/bash
# Build on macOS with Cargo's locked Tauri backend. No separate JS CLI required.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$(uname -s)" == Darwin ]] || { echo '请在 Mac 上运行此脚本。' >&2; exit 1; }
export CARGO_TARGET_DIR="$PWD/src-tauri/target"
product=$(node -p 'require("./src-tauri/tauri.conf.json").productName')
export MACOSX_DEPLOYMENT_TARGET
MACOSX_DEPLOYMENT_TARGET=$(node -p 'require("./src-tauri/tauri.conf.json").bundle.macOS.minimumSystemVersion')
exe=moye
mkdir -p "$PWD/output/packages"
zip="$PWD/output/packages/墨页-macOS-universal.zip"

xcrun --find clang >/dev/null
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npm ci --include=dev --include=optional --no-audit --no-fund
npm test
npm run build
test -s dist/index.html
args=(--release --locked --manifest-path src-tauri/Cargo.toml --bin "$exe" --features custom-protocol)
host=$(rustc -vV | sed -n 's/^host: //p')
cargo test "${args[@]}" --target "$host"
cargo build "${args[@]}" --target aarch64-apple-darwin --target x86_64-apple-darwin

# The app name is localized. Its executable must match Cargo's binary name.
work=$(mktemp -d "${TMPDIR:-/tmp}/moye-check.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
app="$work/$product.app"
plist="$app/Contents/Info.plist"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp LICENSE "$app/Contents/Resources/LICENSE"
cp src-tauri/icons/icon.icns "$app/Contents/Resources/icon.icns"
python3 desktop/notices.py --target aarch64-apple-darwin --target x86_64-apple-darwin \
  --output "$app/Contents/Resources/THIRD-PARTY-NOTICES.txt"
test -s "$app/Contents/Resources/THIRD-PARTY-NOTICES.txt"
xcrun lipo -create "$CARGO_TARGET_DIR/aarch64-apple-darwin/release/$exe" \
  "$CARGO_TARGET_DIR/x86_64-apple-darwin/release/$exe" -output "$app/Contents/MacOS/$exe"
chmod 755 "$app/Contents/MacOS/$exe"

# Keep Finder's type declarations and the app data directory in sync with Tauri.
node --input-type=commonjs - "$exe" > "$work/info.json" <<'NODE'
const {productName, identifier, version, bundle} = require('./src-tauri/tauri.conf.json')
const md = bundle.fileAssociations.find(type => type.ext.includes('md'))
const uti = 'net.daringfireball.markdown'
console.log(JSON.stringify({
  CFBundlePackageType: 'APPL', CFBundleInfoDictionaryVersion: '6.0',
  CFBundleIdentifier: identifier, CFBundleExecutable: process.argv[2],
  CFBundleName: productName, CFBundleDisplayName: productName,
  CFBundleShortVersionString: version, CFBundleVersion: version,
  CFBundleDevelopmentRegion: 'zh_CN', CFBundleLocalizations: ['zh_CN', 'en'],
  CFBundleIconFile: 'icon.icns', LSMinimumSystemVersion: bundle.macOS.minimumSystemVersion,
  NSPrincipalClass: 'NSApplication', NSHighResolutionCapable: true,
  CFBundleDocumentTypes: [{
    CFBundleTypeName: md.name, CFBundleTypeRole: md.role, LSHandlerRank: 'Alternate',
    CFBundleTypeExtensions: md.ext, CFBundleTypeMIMETypes: [md.mimeType],
    LSItemContentTypes: [uti], NSExportableTypes: ['public.html', 'com.adobe.pdf', 'public.zip-archive']
  }],
  UTImportedTypeDeclarations: [{
    UTTypeIdentifier: uti, UTTypeDescription: md.description, UTTypeConformsTo: ['public.plain-text'],
    UTTypeTagSpecification: {'public.filename-extension': md.ext, 'public.mime-type': md.mimeType}
  }]
}))
NODE
plutil -convert xml1 -o "$plist" "$work/info.json"
plutil -lint "$plist"
[[ $(plutil -extract CFBundleExecutable raw -o - "$plist") == "$exe" ]]
[[ $(plutil -extract CFBundleDisplayName raw -o - "$plist") == "$product" ]]
test -x "$app/Contents/MacOS/$exe"
xcrun lipo "$app/Contents/MacOS/$exe" -verify_arch arm64 x86_64
plutil -extract CFBundleDocumentTypes json -o - "$plist" | node -e '
const types = JSON.parse(require("node:fs").readFileSync(0, "utf8"))
const editors = types.filter(t => t.CFBundleTypeRole === "Editor")
const extensions = editors.flatMap(t => t.CFBundleTypeExtensions || [])
for (const ext of ["md", "markdown", "mdown", "mkd", "mdx"]) {
  if (!extensions.includes(ext)) throw Error("缺少 Markdown 编辑器文件关联 ." + ext)
}'

codesign --force --sign - --timestamp=none "$app"
codesign --verify --deep --strict --all-architectures "$app"
ditto -c -k --sequesterRsrc --keepParent "$app" "$work/moye.zip"
ditto -x -k "$work/moye.zip" "$work/check"
check="$work/check/$product.app"
test -x "$check/Contents/MacOS/$exe"
codesign --verify --deep --strict --all-architectures "$check"

if [[ "${GITHUB_ACTIONS:-}" == true ]]; then
  # read_doc updates recent.json only after the bundled JS successfully calls IPC.
  node --input-type=module - "$check/Contents/MacOS/$exe" "$work" <<'NODE'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const {identifier} = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'))
const recent = join(homedir(), 'Library/Application Support', identifier, 'recent.json')
const note = join(process.argv[3], '墨页 打开测试 ' + randomUUID() + '.md')
writeFileSync(note, '# 读写验证\n\n路径包含空格和中文。\n', {flag:'wx'})
const canonical = file => realpathSync.native(file).normalize('NFC')
const expected = canonical(note)
const child = spawn(process.argv[2], [note], {stdio:'inherit'})
let failed, opened = false
child.on('error', error => {failed = error})
const running = () => !failed && child.exitCode === null && child.signalCode === null
try {
  for (let i = 0; i < 90 && !opened; i++) {
    await delay(500)
    if (!running()) throw failed || Error('墨页在读取测试文档前退出')
    try {
      const paths = JSON.parse(readFileSync(recent, 'utf8'))
      opened = paths.length > 0 && canonical(paths[0]) === expected
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  if (!opened) throw Error('墨页在 45 秒内未读取测试文档')
  console.log('已从解压后的应用启动并通过 read_doc 打开', expected)
} finally {
  if (running()) {
    child.kill('SIGTERM')
    for (let i = 0; i < 20 && running(); i++) await delay(100)
    if (running()) child.kill('SIGKILL')
  }
}
NODE
fi
mv -f "$work/moye.zip" "$zip"
printf '已生成 %s\n' "$zip"
