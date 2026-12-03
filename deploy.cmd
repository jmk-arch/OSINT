@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)
echo TRACEFIELD - Vercel production deployment
echo First run: sign in and choose your Vercel account and project when prompted.
echo Source folder: %CD%
call npm run check
if errorlevel 1 goto failed
call npm run build
if errorlevel 1 goto failed
call npx --yes vercel --prod
if errorlevel 1 goto failed
echo Deployment command completed. Open the URL printed by Vercel above.
pause
exit /b 0
:failed
echo The command failed. Review the error above. No success is assumed.
pause
exit /b 1
