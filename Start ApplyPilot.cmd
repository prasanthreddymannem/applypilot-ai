@echo off
setlocal
cd /d "%~dp0"
if exist "runtime\python.exe" (
  "runtime\python.exe" -B run.py --open
) else (
  where py >nul 2>&1
  if errorlevel 1 (
    python start.py
  ) else (
    py -3 start.py
  )
)
if errorlevel 1 (
  echo If ApplyPilot is already running, open http://127.0.0.1:8765 in your browser.
  echo For setup help, see README.md.
  pause
)
