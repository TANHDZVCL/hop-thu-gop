@echo off
chcp 65001 >nul
cd /d "%~dp0"
docker version >nul 2>nul
if errorlevel 1 (
  echo Chua thay Docker. Hay cai Docker Desktop tai https://www.docker.com/products/docker-desktop , mo no len, cho bao "Engine running" roi chay lai file nay.
  pause
  exit /b 1
)
rem Thu muc nay la ban moi (chua co data): lay du lieu cua ban cai cu nam gan day, de khong phai dan lai cookie.
rem Buoc nay khong bat buoc: neu loi thi bo qua va cai nhu ban moi.
set "HUB_P1="
if not exist "data\state.json" if not defined HUB_FRESH (
  for %%I in ("%~dp0..") do set "HUB_P1=%%~fI"
  for %%I in ("%~dp0..\..") do set "HUB_P2=%%~fI"
)
if defined HUB_P1 docker run --rm -v "%cd%:/work" -v "%HUB_P1%:/sib1:ro" -v "%HUB_P2%:/sib2:ro" -e HUB_ROOT=/work python:3.13-alpine python /work/setup/inherit.py
echo [1/2] Sinh cau hinh ...
docker run --rm -v "%cd%:/work" -e HUB_ROOT=/work python:3.13-alpine python /work/setup/setup.py
if errorlevel 1 (
  pause
  exit /b 1
)
echo [2/2] Khoi dong may chu, cong va cac cau noi (lan dau phai tai ve va dung cau noi, mat 5-15 phut) ...
docker compose up -d --build --force-recreate --remove-orphans
if errorlevel 1 (
  docker compose logs --no-log-prefix --tail 8 init 2>nul
  pause
  exit /b 1
)
echo.
set /a tries=0
:wait
docker compose exec -T gateway wget -q -O /dev/null http://127.0.0.1:8080/hub/health >nul 2>nul
if not errorlevel 1 goto ready
set /a tries+=1
if %tries% geq 30 goto ready
timeout /t 2 /nobreak >nul
goto wait
:ready
docker compose exec -T gateway test -f /data/mat-khau-chu.txt >nul 2>nul
if not errorlevel 1 (
  echo ===== TAI KHOAN CHU - lan dau =====
  docker compose exec -T gateway cat /data/mat-khau-chu.txt
  echo ===================================
)
echo Xong. Neu chua dat ten mien trong site.txt, trang chat o: http://localhost:8765
start http://localhost:8765
pause
