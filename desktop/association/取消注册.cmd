@echo off
setlocal DisableDelayedExpansion
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "%~dp0MoyeAssociation.ps1" -Action Remove
set "result=%errorlevel%"
pause
exit /b %result%
