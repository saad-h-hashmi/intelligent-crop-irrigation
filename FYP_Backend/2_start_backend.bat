@echo off
rem Starts the backend for the dashboard and the ESP32. Keep this window and the scheduler window open.
cd /d "%~dp0"
title FYP backend - server
if not exist venv\Scripts\activate.bat (
  echo Run 1_setup_backend.bat first.
  pause
  exit /b 1
)
echo The ESP32 reaches this laptop at http://ADDRESS:8000/api/
echo ADDRESS is the IPv4 address of your Wi-Fi adapter:
ipconfig | findstr /c:"IPv4"
echo.
call venv\Scripts\activate.bat
rem Apply any database changes that came with an update (does nothing when there are none).
python manage.py migrate --noinput
if errorlevel 1 (
  echo The database is not ready. Check that MySQL is running, then start this file again.
  pause
  exit /b 1
)
start "FYP backend - scheduler" cmd /k "call venv\Scripts\activate.bat && python manage.py run_scheduler"
python manage.py runserver 0.0.0.0:8000
pause
