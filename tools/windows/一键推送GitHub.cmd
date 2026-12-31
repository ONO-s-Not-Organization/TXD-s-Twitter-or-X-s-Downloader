@echo off
setlocal
cd /d "%~dp0..\.." || exit /b 1
where node >nul 2>nul || goto :node
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)" || goto :node
node -e "const es = require('esbuild'); if (es.version !== require('./package.json').devDependencies.esbuild) process.exit(1); es.transformSync('0')" >nul 2>nul
if errorlevel 1 (
  echo Installing build dependencies...
  call npm.cmd ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 goto :failed
)
node tools/release.js
if errorlevel 1 goto :failed
pause
exit /b 0
:node
echo Please install Node.js 20+ with npm and Git for Windows.
:failed
echo Release stopped. Check the message above and retry.
pause
exit /b 1
