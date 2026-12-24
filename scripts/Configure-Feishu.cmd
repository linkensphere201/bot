@echo off
setlocal
echo Bot Agent - Feishu setup
echo Enter the App ID and App Secret from the Feishu developer console.
echo The App Secret is hidden and protected with your Windows account.
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0configure-feishu.ps1" -ReplaceSecret
if errorlevel 1 echo Failed to configure Feishu.
pause
