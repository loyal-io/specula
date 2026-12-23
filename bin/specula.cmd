@echo off
rem Comando specula: "specula ." abre a pasta atual; "specula C:\pasta" abre outra.
node "%~dp0..\packages\server\bin\specula.mjs" %*
