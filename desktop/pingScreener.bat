@echo off
chcp 65001 >nul
setlocal
title pingScreener
set "APP=%~dp0app"
set "DIR=%LOCALAPPDATA%\pingScreener\electron-45.8.3"
set "ZIP=%TEMP%\pingScreener-electron.zip"
if not exist "%APP%\main.js" goto notunpacked
if exist "%DIR%\ready.txt" goto run

type "%APP%\msg\first.txt"
echo.
curl.exe -L --fail --retry 3 -o "%ZIP%" "https://github.com/electron/electron/releases/download/v45.8.3/electron-v45.8.3-win32-x64.zip"
if errorlevel 1 goto nodownload
type "%APP%\msg\check.txt"
certutil -hashfile "%ZIP%" SHA256 | findstr /i "ecd177071a451c969516cc945187ea1c9dcd5c95804c852081e8d36a994c7600" >nul
if errorlevel 1 goto badfile
type "%APP%\msg\unpack.txt"
if not exist "%DIR%" mkdir "%DIR%"
tar.exe -xf "%ZIP%" -C "%DIR%"
if errorlevel 1 goto badfile
echo ok>"%DIR%\ready.txt"
del "%ZIP%" >nul 2>nul

:run
start "" "%DIR%\electron.exe" "%APP%"
exit /b 0

:notunpacked
echo Snachala raspakuyte arhiv: pravaya knopka po arhivu, "Izvlech vse".
echo Potom zapustite pingScreener.bat iz raspakovannoy papki.
goto stop
:nodownload
type "%APP%\msg\download.txt"
goto stop
:badfile
type "%APP%\msg\bad.txt"
del "%ZIP%" >nul 2>nul
goto stop
:stop
echo.
pause
exit /b 1
