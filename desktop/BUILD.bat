@echo off
setlocal
cd /d "%~dp0"
title Building CANscope

where node >nul 2>nul
if errorlevel 1 goto :nonode

if exist keys\private.pem goto :havekeys
echo Creating your license signing keys - one time only...
node tools\make-keys.js
if errorlevel 1 goto :err
echo.
echo  *** IMPORTANT: back up the "keys" folder now - USB stick, password manager, etc. ***
echo  *** Without keys\private.pem you cannot create license keys for customers.      ***
echo.
pause
:havekeys
copy /y keys\public.pem public.pem >nul

if not exist node_modules\rcedit\package.json goto :install
if not exist node_modules\koffi\package.json goto :install
if not exist node_modules\serialport\package.json goto :install
if exist node_modules\electron\dist goto :haveelectron
:install
echo Installing build tools - the first time takes a few minutes...
call npm install
if errorlevel 1 goto :err
:haveelectron

echo Building the app...
node tools\package.js
if errorlevel 1 goto :err

set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if not exist "%ISCC%" set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if not exist "%ISCC%" set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
if not exist "%ISCC%" for /f "delims=" %%I in ('where ISCC.exe 2^>nul') do set "ISCC=%%I"
if not exist "%ISCC%" goto :noinno
echo Making the installer with Inno Setup...
"%ISCC%" installer\CANscope.iss
if errorlevel 1 goto :err
echo.
echo  Done!  Your installer is in:  installer\Output\
explorer installer\Output
goto :end

:noinno
echo.
echo  App built in dist\win-unpacked  - run CANscope.exe there to try it.
echo  To make the installer: install Inno Setup 6, open installer\CANscope.iss and press Compile.
goto :end

:nonode
echo Node.js is needed to build CANscope. Opening the download page...
echo Install the "LTS" version, then double-click BUILD.bat again.
start https://nodejs.org/
goto :end

:err
echo.
echo  Build failed - see the messages above.
:end
pause
