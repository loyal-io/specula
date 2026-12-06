# Remove o comando `specula`: tira a pasta `bin` do Specula do PATH do seu usuário.

$ErrorActionPreference = 'Stop'

$bin = (Resolve-Path (Join-Path $PSScriptRoot '..\bin')).Path
$current = [Environment]::GetEnvironmentVariable('Path', 'User')
$entries = @($current -split ';' | Where-Object { $_ -ne '' -and $_ -ne $bin })

[Environment]::SetEnvironmentVariable('Path', ($entries -join ';'), 'User')
Write-Host "Pronto: $bin saiu do PATH do seu usuario. Abra um terminal novo."
