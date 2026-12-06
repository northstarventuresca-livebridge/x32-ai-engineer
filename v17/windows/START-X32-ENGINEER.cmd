@echo off
cd /d "%~dp0"
py -3 x32_engineer_bridge.py
if errorlevel 1 python x32_engineer_bridge.py
pause
