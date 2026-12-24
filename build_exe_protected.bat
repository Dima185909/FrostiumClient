@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Build Protected FrostiumClient.exe (Nuitka Native)

set "BUILD_TMP=%TEMP%\FrostiumBuild"
set "UI_STAGE=%BUILD_TMP%\ui_stage"
set "NUITKA_OUT=%BUILD_TMP%\nuitka_out"
set "PA_OUT=%BUILD_TMP%\pyarmor_dist"

if not exist "%BUILD_TMP%" mkdir "%BUILD_TMP%"

set "PY_CMD="
where py >nul 2>&1 && set "PY_CMD=py -3"
if "%PY_CMD%"=="" (
    python -c "import sys" >nul 2>&1 && set "PY_CMD=python"
)

if "%PY_CMD%"=="" (
    echo [ERROR] Python 3.12+ not found. Run build_exe.bat once or install Python.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [1/5] Creating virtual environment...
    %PY_CMD% -m venv .venv
)

call ".venv\Scripts\activate.bat"

echo [2/5] Installing dependencies and Nuitka compiler...
python -m pip install -U -r requirements.txt nuitka zstandard ordered-set -q

echo [3/5] Preparing minified UI staging folder outside OneDrive...
python _protect_ui.py
if errorlevel 1 (
    echo [ERROR] UI protection step failed.
    pause
    exit /b 1
)

echo [4/5] Compiling Python into native machine code with Nuitka in %%TEMP%%...
python -m nuitka ^
    --onefile ^
    --assume-yes-for-downloads ^
    --windows-console-mode=disable ^
    --windows-icon-from-ico="ui\frostium.ico" ^
    --include-data-dir="%UI_STAGE%=ui" ^
    --include-package=core ^
    --output-dir="%NUITKA_OUT%" ^
    --output-filename="FrostiumClient.exe" ^
    launcher.py

if exist "%NUITKA_OUT%\FrostiumClient.exe" (
    set "DESKTOP_DIR=%USERPROFILE%\OneDrive\Desktop"
    if not exist "%DESKTOP_DIR%" set "DESKTOP_DIR=%USERPROFILE%\Desktop"
    echo [5/5] Copying FrostiumClient.exe to "%DESKTOP_DIR%"...
    copy /Y "%NUITKA_OUT%\FrostiumClient.exe" "%DESKTOP_DIR%\FrostiumClient.exe"
    if errorlevel 1 (
        echo [WARN] Could not copy to Desktop. Opening build folder instead...
        explorer /select,"%NUITKA_OUT%\FrostiumClient.exe"
    ) else (
        echo.
        echo [DONE] FrostiumClient.exe is now on your Desktop!
        explorer /select,"%DESKTOP_DIR%\FrostiumClient.exe"
    )
) else (
    echo.
    echo [WARN] Nuitka build failed. Trying PyArmor + PyInstaller fallback in %%TEMP%%...
    python -m pip install -U pyarmor pyinstaller -q
    rmdir /s /q "%PA_OUT%" 2>nul
    pyarmor gen -O "%PA_OUT%" launcher.py core
    if errorlevel 1 (
        echo [ERROR] PyArmor obfuscation failed too. Check console output above.
        pause
        exit /b 1
    )
    pyinstaller --noconfirm --onefile --windowed ^
        --icon "ui\frostium.ico" ^
        --name FrostiumClient ^
        --distpath "%BUILD_TMP%\dist" ^
        --workpath "%BUILD_TMP%\work" ^
        --specpath "%BUILD_TMP%" ^
        --add-data "%UI_STAGE%;ui" ^
        --paths "%PA_OUT%" ^
        "%PA_OUT%\launcher.py"
    if exist "%BUILD_TMP%\dist\FrostiumClient.exe" (
        copy /Y "%BUILD_TMP%\dist\FrostiumClient.exe" "..\FrostiumClient.exe" >nul
        echo [DONE] Protected FrostiumClient.exe (PyArmor + PyInstaller) is now on your Desktop!
    ) else (
        echo [ERROR] Both Nuitka and PyArmor+PyInstaller builds failed.
    )
)
pause
