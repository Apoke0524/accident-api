@echo off
cd /d "%~dp0"
call mvn clean package
if errorlevel 1 exit /b 1
java -jar target\accident-api-1.0-jar-with-dependencies.jar
