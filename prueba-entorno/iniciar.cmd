@echo off
rem Arranca el servidor de la prueba minimizado. Cerrar su ventana detiene la prueba.
start "Galibos prueba" /min "%~dp0node\node.exe" "%~dp0app\servidor.mjs"
