# In-memory model only. The test never calls the real registry or launches Windows Settings.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'MoyeAssociation.ps1') -Action LoadFunctions

class MockKey {
    [hashtable] $Values = @{}
    [int] $ValueCount
    [int] $SubKeyCount
    [object] GetValue([string]$name, [object]$fallback, [object]$options) {
        if ($this.Values.ContainsKey($name)) { return $this.Values[$name] }
        return $fallback
    }
    [void] SetValue([string]$name, [string]$value, [object]$kind) {
        if ($kind -ne [Microsoft.Win32.RegistryValueKind]::String) { throw 'Expected REG_SZ' }
        $this.Values[$name] = $value
        $this.ValueCount = $this.Values.Count
    }
    [void] DeleteValue([string]$name, [bool]$strict) {
        $this.Values.Remove($name)
        $this.ValueCount = $this.Values.Count
    }
    [void] Dispose() {}
}
class MockRoot {
    [hashtable] $Keys = @{}
    [MockKey] OpenSubKey([string]$path, [bool]$write) {
        if ($this.Keys.ContainsKey($path)) {
            $n = 0
            foreach ($item in $this.Keys.Keys) { if ($item.StartsWith($path + '\')) { $n++ } }
            $this.Keys[$path].SubKeyCount = $n
            return $this.Keys[$path]
        }
        return $null
    }
    [MockKey] CreateSubKey([string]$path) {
        if ($path -notmatch '^Software\\(?:Classes\\|Moye\.Portable|RegisteredApplications)') { throw 'unexpected key' }
        if (!$this.Keys.ContainsKey($path)) { $this.Keys[$path] = [MockKey]::new() }
        return $this.Keys[$path]
    }
    [void] DeleteSubKey([string]$path, [bool]$strict) {
        $key = $this.OpenSubKey($path, $false)
        if ($key -and ($key.ValueCount -or $key.SubKeyCount)) { throw 'Removed a nonempty key' }
        $this.Keys.Remove($path)
    }
}
function Confirm-Result([bool]$ok, [string]$message) { if (!$ok) { throw $message } }
$root = [MockRoot]::new()
$exe = 'Z:\虚拟 路径 & #100% (portable)!\墨页.exe'
$moved = 'Z:\换位置\墨页.exe'
$cmd = 'Software\Classes\Applications\墨页.exe\shell\open\command'
$progid = 'Moye.Portable.Markdown'
$cap = 'Software\Moye.Portable\Capabilities'
$shared = 'Software\Classes\.md\OpenWithProgids'
$types = 'Software\Classes\Applications\墨页.exe\SupportedTypes'
Write-MoyeValue $root $shared 'Different.Editor' ''
Write-MoyeValue $root $types '.md' ''
Write-MoyeValue $root 'Software\Classes\.md' '' 'Existing.Default'
Write-MoyeValue $root "Software\Classes\$progid" 'Existing.Extra' 'leave me'
Confirm-Result (Set-MoyeRegistration $root $exe $false) 'Registration'
Confirm-Result (Set-MoyeRegistration $root $exe $false) 'Idempotence'
Confirm-Result ((Read-MoyeValue $root $cmd '') -ceq ('"' + $exe + '" "%1"')) 'Quoted path and file argument'
Confirm-Result ((Read-MoyeValue $root 'Software\RegisteredApplications' '墨页') -eq $cap) 'Default apps'
foreach ($ext in '.md','.markdown','.mdown','.mkd','.mdx') {
    Confirm-Result ((Read-MoyeValue $root $types $ext) -ceq '') "SupportedTypes $ext"
    Confirm-Result ((Read-MoyeValue $root "Software\Classes\$ext\OpenWithProgids" $progid) -ceq '') "OpenWith $ext"
    Confirm-Result ((Read-MoyeValue $root "$cap\FileAssociations" $ext) -ceq $progid) "Capabilities $ext"
}
Confirm-Result ((Read-MoyeValue $root 'Software\Classes\.md' '') -eq 'Existing.Default') 'Default changed'
Confirm-Result (Set-MoyeRegistration $root $moved $false) 'Relocation'
Confirm-Result ((Read-MoyeValue $root $cmd '') -ceq ('"' + $moved + '" "%1"')) 'Relocated command'
Confirm-Result (Set-MoyeRegistration $root $moved $true) 'Unregistration'
Confirm-Result (!(Set-MoyeRegistration $root $moved $true)) 'Repeated unregistration'
Confirm-Result ($null -eq (Read-MoyeValue $root $cmd '')) 'Command removed'
Confirm-Result ($null -eq (Read-MoyeValue $root $shared $progid)) 'OpenWith removed'
Confirm-Result ($null -eq (Read-MoyeValue $root 'Software\RegisteredApplications' '墨页')) 'Capabilities removed'
Confirm-Result ((Read-MoyeValue $root $shared 'Different.Editor') -ceq '') 'Other ProgID preserved'
Confirm-Result ((Read-MoyeValue $root $types '.md') -ceq '') 'Original SupportedTypes preserved'
Confirm-Result ((Read-MoyeValue $root "Software\Classes\$progid" 'Existing.Extra') -ceq 'leave me') 'Foreign value preserved'
Confirm-Result ((Read-MoyeValue $root 'Software\Classes\.md' '') -eq 'Existing.Default') 'Default preserved'
$other = [MockRoot]::new()
Write-MoyeValue $other $cmd '' '"C:\unrelated.exe" "%1"'
$blocked = $false
try { [void](Set-MoyeRegistration $other $exe $false) } catch { $blocked = $true }
Confirm-Result ($blocked -and $other.Keys.Count -eq 1) 'Conflict must stop before writing'
Confirm-Result (!(Set-MoyeRegistration $other $exe $true)) 'No removal of foreign registrations'
Confirm-Result ((Read-MoyeValue $other $cmd '') -ceq '"C:\unrelated.exe" "%1"') 'Other handler preserved'
Write-Host 'PASS: quoting, 5 extensions, idempotence, relocation, uninstall and collision handling, no live registry.'
