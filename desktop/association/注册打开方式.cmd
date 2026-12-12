@echo off
setlocal DisableDelayedExpansion
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "%~dp0MoyeAssociation.ps1" -Action Register
set "result=%errorlevel%"
if not "%result%"=="0" pause
exit /b %result%
