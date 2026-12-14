@echo off
rem First-time setup of the backend. Run it once, AFTER running crop_irrigation.sql in MySQL Workbench.
cd /d "%~dp0"
title FYP backend - first-time setup

set "PY="
py -3 --version >nul 2>nul && set "PY=py -3"
if not defined PY python --version >nul 2>nul && set "PY=python"
if not defined PY (
  echo Python was not found. Install Python 3.12 from https://www.python.org/downloads/
  echo and tick "Add python.exe to PATH" on the first screen. Then run this file again.
  pause
  exit /b 1
)
%PY% -c "import sys; sys.exit(0 if (3, 10) <= sys.version_info[:2] <= (3, 14) else 1)"
if errorlevel 1 (
  echo Your Python version is not 3.10 to 3.14. Install Python 3.12 from python.org, then run this file again.
  pause
  exit /b 1
)

if not exist venv\Scripts\activate.bat (
  echo Creating the Python environment in the venv folder...
  %PY% -m venv venv
  if errorlevel 1 (
    echo Could not create the environment.
    pause
    exit /b 1
  )
)
call venv\Scripts\activate.bat

echo Installing the packages - this needs the internet and takes a minute...
python -m pip install --upgrade pip >nul
python -m pip install -r requirements.txt
if errorlevel 1 (
  echo Installing the packages failed. Check the internet connection and try again.
  pause
  exit /b 1
)

echo Checking the database...
python manage.py migrate
if errorlevel 1 (
  echo The database is not ready. Check that MySQL is running and that you ran crop_irrigation.sql
  echo in MySQL Workbench - File, Open SQL Script, then the lightning button.
  pause
  exit /b 1
)

echo.
echo Now make your admin login - type a username, an email or just press Enter, then a password twice:
python manage.py createsuperuser

echo.
echo Setup finished. From now on, double-click 2_start_backend.bat to start the backend.
pause
