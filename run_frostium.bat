@echo off
cd /d "%~dp0"
title FrostiumClient Setup

set "PY_CMD="
where py >nul 2>&1 && set "PY_CMD=py -3"
if "%PY_CMD%"=="" (
    python -c "import sys" >nul 2>&1 && set "PY_CMD=python"
)

if "%PY_CMD%"=="" (
    echo [ERROR] Python 3 not found. Install Python 3.14 and check "Add python.exe to PATH".
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [1/3] Creating virtual environment...
    %PY_CMD% -m venv .venv
)

echo [2/3] Installing dependencies...
".venv\Scripts\python.exe" -m pip install -r requirements.txt -q

if exist "create_shortcut.bat" (
    echo [3/3] Creating Desktop shortcut (no console window)...
    call create_shortcut.bat
)

start "" ".venv\Scripts\pythonw.exe" launcher.py
exit /b 0
