@echo off
setlocal
cd /d "%~dp0"
if not exist "backend\.venv" py -3 -m venv backend\.venv
call "backend\.venv\Scripts\activate.bat"
python -m pip install -r backend\requirements.txt
start "TELECOM 3D API" cmd /k "cd /d ""%~dp0backend"" && call .venv\Scripts\activate.bat && python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
cd /d "%~dp0frontend"
if not exist node_modules npm install
npm run dev
