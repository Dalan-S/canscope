@echo off
cd /d "%~dp0"
if not exist node_modules\electron\package.json call npm install
copy /y keys\public.pem public.pem >nul 2>nul
call npx electron .
