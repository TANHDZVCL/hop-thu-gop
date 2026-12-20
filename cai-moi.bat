@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo CAI MOI HOAN TOAN: bo du lieu dang dung o thu muc nay va bat dau lai tu dau.
echo  - Phai dang nhap lai bang mat khau chu moi va dan lai cookie cua tung tai khoan Facebook.
echo  - Doi lai: tin nhan cu duoc tai lai theo cai dat hien tai (history, ma PIN Messenger).
echo  - Du lieu cu khong bi xoa: thu muc data duoc doi ten thanh data-cu-...
set "ANS="
set /p ANS=Go Y roi bam Enter de tiep tuc, hoac dong cua so nay de thoi: 
if /i not "%ANS%"=="Y" exit /b 0
if exist docker-compose.yml docker compose down
if exist data ren data data-cu-%RANDOM%
set HUB_FRESH=1
call "%~dp0start.bat"
