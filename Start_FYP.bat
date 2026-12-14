@echo off
rem Starts the whole system on the laptop: the backend (with its scheduler) and the website.
rem Do the first-time setup before using this: FYP_Backend\1_setup_backend.bat
cd /d "%~dp0"
start "FYP backend" "%~dp0FYP_Backend\2_start_backend.bat"
echo Starting the backend, then the website in a few seconds...
timeout /t 6 /nobreak >nul
start "FYP website" "%~dp0FYP_Frontend\start_website.bat"
