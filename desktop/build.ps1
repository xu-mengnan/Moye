# Requires Node 24, Rust and the MSVC x64 tools. Run from a developer shell.
[CmdletBinding()]
param([switch]$SkipInstall)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    if (!$SkipInstall) {
        npm.cmd ci --no-fund --no-audit
        if ($LASTEXITCODE) {throw 'npm ci failed'}
    }
    npm.cmd test
    if ($LASTEXITCODE) {throw 'Frontend tests failed'}
    npm.cmd run build
    if ($LASTEXITCODE) {throw 'Frontend build failed'}
    $target = 'x86_64-pc-windows-msvc'
    $flags = @('-C', 'target-feature=+crt-static', "--remap-path-prefix=$((Get-Location).Path)=/moye")
    if ($env:USERPROFILE) { $flags += "--remap-path-prefix=$env:USERPROFILE=/build" }
    if ($env:CARGO_HOME) { $flags += "--remap-path-prefix=$env:CARGO_HOME=/cargo" }
    $env:CARGO_ENCODED_RUSTFLAGS = $flags -join [char]31
    $env:CARGO_TARGET_DIR = (Join-Path (Get-Location) 'src-tauri\target')
    cargo test --release --locked --target $target --manifest-path src-tauri/Cargo.toml
    if ($LASTEXITCODE) {throw 'Native tests failed'}
    cargo build --release --locked --target $target --manifest-path src-tauri/Cargo.toml
    if ($LASTEXITCODE) {throw 'Native build failed'}
    $name = [string][char]0x58A8 + [char]0x9875 + '.exe'
    Copy-Item -LiteralPath "src-tauri\target\$target\release\moye.exe" -Destination $name -Force
    Get-ChildItem -LiteralPath 'desktop\association' -File |
      Where-Object { $_.Name -ne 'test.ps1' } |
      Copy-Item -Destination '.' -Force
    Get-Item -LiteralPath $name | Select-Object FullName, Length
} finally {Pop-Location}
