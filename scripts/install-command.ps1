# Instala o comando `specula` no terminal: põe a pasta `bin` do Specula no PATH do seu usuário.
# Não precisa de administrador e não mexe no PATH do sistema. Desfazer: uninstall-command.ps1.
# Depois de rodar, abra um terminal novo.

$ErrorActionPreference = 'Stop'

$bin = (Resolve-Path (Join-Path $PSScriptRoot '..\bin')).Path
$current = [Environment]::GetEnvironmentVariable('Path', 'User')
$entries = @($current -split ';' | Where-Object { $_ -ne '' })

if ($entries -contains $bin) {
  Write-Host "O comando specula ja esta instalado ($bin)."
  exit 0
}

[Environment]::SetEnvironmentVariable('Path', (($entries + $bin) -join ';'), 'User')
Write-Host "Pronto: $bin entrou no PATH do seu usuario."
Write-Host 'Abra um terminal novo e rode: specula .'
