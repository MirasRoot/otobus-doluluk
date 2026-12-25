@echo off
chcp 65001 >nul
title Gelen Otobus
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. https://nodejs.org adresinden 24 veya ustunu kur.
  pause
  exit /b 1
)
node scripts\baslat.js
if errorlevel 1 pause
