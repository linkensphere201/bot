@echo off
setlocal
echo Starting Bot Agent...
powershell.exe -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0..\scripts\launch-local.ps1" %1
if errorlevel 1 (
  echo Bot Agent could not start. See the error above and the logs in .local.
  if /i not "%~1"=="-NoBrowser" pause
  exit /b 1
)
exit /b 0
