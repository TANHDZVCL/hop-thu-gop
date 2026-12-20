@echo off
chcp 65001 >nul
cd /d "%~dp0"
docker version >nul 2>nul
if errorlevel 1 (
  echo Chua thay Docker. Hay mo Docker Desktop, cho bao "Engine running" roi chay lai file nay.
  pause
  exit /b 1
)
echo Cap nhat: tai ban moi nhat ve thu muc nay. Du lieu, tin nhan va dang nhap Facebook giu nguyen.
docker run --rm -v "%cd%:/work" -e HUB_ROOT=/work python:3.13-alpine python /work/setup/update.py
if errorlevel 1 (
  pause
  exit /b 1
)
call "%~dp0start.bat"
