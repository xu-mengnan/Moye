# Standalone per-user registration for the portable build. Windows PowerShell 5.1+.
[CmdletBinding()]
param([Parameter(Mandatory)][ValidateSet('Register','Remove','LoadFunctions')][string]$Action, [switch]$NoSettings)
$ErrorActionPreference = 'Stop'

function Get-MoyeAssociationPlan([string]$Exe) {
    $app = 'Software\Classes\Applications\墨页.exe'
    $id = 'Moye.Portable.Markdown'
    $type = "Software\Classes\$id"
    $caps = 'Software\Moye.Portable\Capabilities'
    $command = '"{0}" "%1"' -f $Exe
    $icon = '"{0}",0' -f $Exe
    function New-MoyeSlot($Path, $Name, $Value) {
        [pscustomobject]@{ Path=$Path; Name=$Name; Value=$Value; Id="$Path|$Name" }
    }

    New-MoyeSlot $type '' 'Markdown 文档'
    New-MoyeSlot "$type\DefaultIcon" '' $icon
    New-MoyeSlot "$type\shell\open\command" '' $command
    New-MoyeSlot "$type\Application" 'ApplicationName' '墨页'
    New-MoyeSlot "$type\Application" 'ApplicationIcon' $icon
    New-MoyeSlot $app 'FriendlyAppName' '墨页'
    New-MoyeSlot "$app\shell\open\command" '' $command
    New-MoyeSlot $caps 'ApplicationName' '墨页'
    New-MoyeSlot $caps 'ApplicationDescription' '使用墨页打开和编辑本地 Markdown 文档'
    New-MoyeSlot $caps 'ApplicationIcon' $icon
    foreach ($ext in '.md','.markdown','.mdown','.mkd','.mdx') {
        New-MoyeSlot "$app\SupportedTypes" $ext ''
        New-MoyeSlot "$caps\FileAssociations" $ext $id
        New-MoyeSlot "Software\Classes\$ext\OpenWithProgids" $id ''
    }
    New-MoyeSlot 'Software\RegisteredApplications' '墨页' $caps
}

function Read-MoyeValue($Root, $Path, $Name) {
    $key = $Root.OpenSubKey($Path, $false)
    if ($null -eq $key) { return }
    try { return $key.GetValue($Name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames) }
    finally { $key.Dispose() }
}

function Write-MoyeValue($Root, $Path, $Name, $Value) {
    $key = $Root.CreateSubKey($Path)
    try { $key.SetValue($Name, $Value, [Microsoft.Win32.RegistryValueKind]::String) }
    finally { $key.Dispose() }
}

function Remove-MoyeValue($Root, $Path, $Name, $Value) {
    # Never delete a subtree. Leave values changed later by another application intact.
    $key = $Root.OpenSubKey($Path, $true)
    if ($null -eq $key) { return }
    try {
        if ($key.GetValue($Name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames) -ceq $Value) {
            $key.DeleteValue($Name, $false)
        }
    } finally { $key.Dispose() }

    while ($Path -match '^Software\\(?:Moye\.Portable|Classes\\(?:Moye\.Portable\.Markdown|Applications\\墨页\.exe))(?:\\|$)') {
        $key = $Root.OpenSubKey($Path, $false)
        if ($null -eq $key) { break }
        try { $empty = $key.ValueCount -eq 0 -and $key.SubKeyCount -eq 0 }
        finally { $key.Dispose() }
        if (!$empty) { break }
        $Root.DeleteSubKey($Path, $false)
        $Path = $Path.Substring(0, $Path.LastIndexOf('\'))
    }
}

function Set-MoyeRegistration($Root, [string]$Exe, [bool]$Remove) {
    $statePath = 'Software\Moye.Portable'
    $marker = 'AssociationState'
    $raw = Read-MoyeValue $Root $statePath $marker
    $keep = @()
    $oldExe = $Exe
    if ($null -ne $raw) {
        $state = ConvertFrom-Json -InputObject $raw
        $oldExe = [string]$state.exe
        if ($state.version -ne 1 -or ![IO.Path]::IsPathRooted($oldExe) -or [IO.Path]::GetFileName($oldExe) -ne '墨页.exe') {
            throw '现有注册信息无法识别，已停止操作。'
        }
        if ($oldExe -ne $Exe -and [IO.File]::Exists($oldExe)) {
            throw "另一个位置的墨页已注册。请先在原目录取消注册。原位置为 $oldExe"
        }
        $keep = @($state.keep)
    } elseif ($Remove) { return $false }

    $previous = @(Get-MoyeAssociationPlan $oldExe)
    $next = @(Get-MoyeAssociationPlan $Exe)
    # Validate the whole plan before making changes. Keep any pre-existing equal values.
    for ($i = 0; $i -lt $next.Count; ++$i) {
        $slot = $next[$i]
        $before = Read-MoyeValue $Root $slot.Path $slot.Name
        if ($null -eq $before) { continue }
        if ($null -eq $raw -and $before -ceq $slot.Value) { $keep += $slot.Id }
        if ($keep -contains $slot.Id -and $Remove) { continue }
        $owned = $null -ne $raw -and $keep -notcontains $slot.Id -and $before -ceq $previous[$i].Value
        if (!$owned -and $before -cne $slot.Value) {
            throw "检测到其他注册信息，为避免覆盖已停止操作。位置为 $($slot.Path)"
        }
    }
    if ($Remove) {
        foreach ($slot in $previous) {
            if ($keep -notcontains $slot.Id) { Remove-MoyeValue $Root $slot.Path $slot.Name $slot.Value }
        }
        Remove-MoyeValue $Root $statePath $marker $raw
    } else {
        $stamp = ConvertTo-Json -InputObject @{version=1; exe=$Exe; keep=$keep} -Compress
        Write-MoyeValue $Root $statePath $marker $stamp
        foreach ($slot in $next) {
            if ($keep -notcontains $slot.Id) { Write-MoyeValue $Root $slot.Path $slot.Name $slot.Value }
        }
    }
    return $true
}

if ($Action -eq 'LoadFunctions') { return }
try {
    $exe = [IO.Path]::Combine($PSScriptRoot, '墨页.exe')
    if ($Action -eq 'Register' -and ![IO.File]::Exists($exe)) {
        throw '未找到墨页.exe。请先完整解压，然后在程序所在文件夹运行此脚本。'
    }
    $remove = $Action -eq 'Remove'
    $changed = Set-MoyeRegistration ([Microsoft.Win32.Registry]::CurrentUser) $exe $remove
    if (!$changed) {
        Write-Host '当前用户没有此便携版的注册记录。'
        exit 0
    }

    try {
        Add-Type -Namespace Moye -Name Shell -MemberDefinition '
            [System.Runtime.InteropServices.DllImport("shell32.dll")]
            public static extern void SHChangeNotify(int eventId, uint flags, System.IntPtr item1, System.IntPtr item2);'
        [Moye.Shell]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
    } catch { Write-Warning '资源管理器未能立即刷新。如列表未更新，请重新登录 Windows。' }

    if ($remove) {
        Write-Host '已移除本便携版的注册信息。如果曾将墨页设为默认应用，请在 Windows 设置中重新选择默认应用。'
    } else {
        Write-Host '已将墨页添加到当前用户的打开方式。请在默认应用中选择 .md 和需要的其他扩展名。'
        if ($NoSettings) { exit 0 }
        $uri = 'ms-settings:defaultapps'
        if ([Environment]::OSVersion.Version.Build -ge 22000) {
            $uri += '?registeredAppUser=' + [Uri]::EscapeDataString('墨页')
        }
        try { [void][Diagnostics.Process]::Start([Diagnostics.ProcessStartInfo]@{FileName=$uri; UseShellExecute=$true}) }
        catch { Write-Warning '请手动打开 Windows 设置 → 应用 → 默认应用，搜索 .md 并选择墨页。' }
    }
    exit 0
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
