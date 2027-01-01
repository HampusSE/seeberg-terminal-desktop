@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Installera Node.js 24.14 eller senare. & pause & exit /b 1)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(+(a<24||(a==24&&b<14)))" || (echo Uppdatera Node.js till minst 24.14. & pause & exit /b 1)
node -e "const fs=require('node:fs');const names=Object.keys(require('./package.json').dependencies);process.exit(names.every(name=>fs.existsSync('node_modules/'+name+'/package.json'))?0:1)"
if errorlevel 1 (
  call npm ci --ignore-scripts --no-fund --no-audit
  if errorlevel 1 (pause & exit /b 1)
)
node launch.mjs
if errorlevel 1 pause
