@echo off
cd /d "%~dp0"
title Make a CANscope license key
if not exist keys\private.pem (echo No signing keys yet - run BUILD.bat first. & pause & exit /b 1)
set /p NAME=Customer name: 
set /p EMAIL=Customer email: 
set /p SEATS=Number of PCs [1]: 
if "%SEATS%"=="" set SEATS=1
node tools\keygen.js --name "%NAME%" --email "%EMAIL%" --seats %SEATS% > "%TEMP%\canscope-key.txt"
if errorlevel 1 (pause & exit /b 1)
echo.
type "%TEMP%\canscope-key.txt"
type "%TEMP%\canscope-key.txt" | clip
echo.
echo The key above is copied to the clipboard and logged in keys\issued.csv.
echo Send it to the customer: Help - License... - paste - Activate.
pause
