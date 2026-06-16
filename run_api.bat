@echo off
:: 勿動!!! 這是自動化腳本設計，我搞超久
cd /d "%~dp0"

taskkill /F /IM java.exe >nul 2>&1
taskkill /F /IM javaw.exe >nul 2>&1

set CP=target\classes;src\main\java;lib\*

start javaw -cp %CP% AccidentService
start javaw -cp %CP% ReportApiServer

exit