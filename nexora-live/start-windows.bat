@echo off
chcp 65001 >nul
cd /d "%~dp0"
title NEXORA LIVE
py -3 -c "import sys; sys.exit(sys.version_info < (3, 12))" >nul 2>&1
if not errorlevel 1 (
  py -3 start.py
  goto end
)
python -c "import sys; sys.exit(sys.version_info < (3, 12))" >nul 2>&1
if not errorlevel 1 (
  python start.py
  goto end
)
echo Python 3.12+ is required.
echo Opening the download page. During setup tick "Add python.exe to PATH",
echo then run this file again.
start "" https://www.python.org/downloads/windows/
:end
echo.
pause
