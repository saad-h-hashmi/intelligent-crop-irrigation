@echo off
rem Checks the farm assistant's Gemini key and model. The key itself is never shown.
cd /d "%~dp0"
title FYP backend - Gemini check
if not exist venv\Scripts\activate.bat (
  echo Run 1_setup_backend.bat first.
  pause
  exit /b 1
)
if not exist .env (
  echo There is no .env file in this folder. Copy .env.example, rename the copy to .env,
  echo open it in Notepad and paste your Gemini key after GEMINI_API_KEY=
  echo.
)
call venv\Scripts\activate.bat
python manage.py check_gemini
echo.
echo This result is also saved in gemini_check_result.txt in this folder.
pause
