@echo off
rem Comando specula: "specula ." mostra a pasta atual; "specula C:\pasta" mostra outra.
node "%~dp0..\packages\server\bin\specula.mjs" %*
