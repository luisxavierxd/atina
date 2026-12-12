@echo off
rem Corrida del banco (Programador de tareas, cada 5 h). Ver README, "Banco grande, día con día".
cd /d "%~dp0.."
if not exist .runs mkdir .runs
node pipeline\daily.mjs --commit >> .runs\daily.log 2>&1
