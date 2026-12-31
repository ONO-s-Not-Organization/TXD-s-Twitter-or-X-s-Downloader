@echo off
cd /d "%~dp0..\.." || exit /b 1
node "tools\upstream.js"
set "result=%errorlevel%"
pause
exit /b %result%
