@echo off
setlocal
title Nifty Pine charts
cd /d "%~dp0"

if not exist "app\index.html" goto notunzipped

set "PY="
py -3 -c "import sys" >nul 2>&1 && set "PY=py -3"
if not defined PY python -c "import sys; sys.exit(sys.version_info[0] != 3)" >nul 2>&1 && set "PY=python"
if not defined PY goto nopython

if not exist ".venv\Scripts\python.exe" %PY% -m venv .venv
if not exist ".venv\Scripts\python.exe" goto setupfailed
set "VPY=%~dp0.venv\Scripts\python.exe"

"%VPY%" -c "import yfinance, nsetools" >nul 2>&1 && goto start
echo First run: installing what the charts need. This can take a few minutes.
"%VPY%" -m pip install --disable-pip-version-check --quiet yfinance nsetools
"%VPY%" -c "import yfinance, nsetools" >nul 2>&1 || goto setupfailed

:start
"%VPY%" -u server.py
echo.
pause
exit /b

:nopython
echo Python 3 was not found. Install it from https://www.python.org/downloads/
echo and tick "Add python.exe to PATH", then run this file again.
pause
exit /b 1

:setupfailed
echo Setup failed. Check your internet connection, delete the .venv folder here
echo if there is one, then run this file again.
pause
exit /b 1

:notunzipped
echo The app folder is missing. Right-click the zip, choose Extract All,
echo then run this file from the extracted folder.
pause
exit /b 1
