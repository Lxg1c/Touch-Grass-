@echo off
setlocal DisableDelayedExpansion
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Install.ps1" %*
if errorlevel 1 (
    echo.
    echo Check the error above. Extract the full ZIP before starting setup.
    pause
    exit /b 1
)
