@echo off
rem Starts the website at http://localhost:5173 . Start the backend first: FYP_Backend\2_start_backend.bat
cd /d "%~dp0"
title FYP website
where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install the LTS version from https://nodejs.org - keep the default options.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing the website's packages - first time only, it takes a few minutes...
  call npm install
  if errorlevel 1 (
    echo npm install failed. Check the internet connection and try again.
    pause
    exit /b 1
  )
)
call npm run dev -- --open
pause
