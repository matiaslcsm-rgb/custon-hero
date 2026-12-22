@echo off
title Custon Hero
cd /d "%~dp0"
echo Deja esta ventana abierta mientras juegas. Para salir, cerrala.
start "" http://localhost:8768
node tools\serve.js
if errorlevel 1 echo Si el juego se abrio igual, ya estaba prendido: podes cerrar esta ventana.
pause
