@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 24 LTS first. & pause & exit /b 1)
if not exist "backend\node_modules\express\package.json" (
 call npm ci --prefix backend --no-fund --no-audit || goto fail
)
if not exist "dist\index.html" (
 call npm ci --no-fund --no-audit || goto fail
 call npm run build || goto fail
)
node backend/src/server.js --open
if errorlevel 1 goto fail
exit /b
:fail
pause
exit /b 1
