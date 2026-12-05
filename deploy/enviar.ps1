<#
.SYNOPSIS
  Envia o projeto do seu Windows para a VPS e (re)sobe os containers.

.DESCRIPTION
  Empacota o projeto (sem node_modules, dist e .env), copia via scp, extrai na VPS
  e roda deploy/atualizar.sh. O .env da VPS nunca é sobrescrito.
  Precisa do cliente OpenSSH do Windows (ssh e scp já vêm no Windows 10/11).

.EXAMPLE
  .\deploy\enviar.ps1 -Servidor root@203.0.113.10

.EXAMPLE
  .\deploy\enviar.ps1 -Servidor usuario@aquanivel.norum.com.br -SemSubir
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$Servidor,

  # Pasta do projeto na VPS.
  [string]$Pasta = 'aquanivel',

  # Só copia os arquivos, sem reconstruir/reiniciar os containers.
  [switch]$SemSubir
)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$pacote = Join-Path $env:TEMP 'aquanivel-deploy.tgz'

Write-Host "Empacotando $raiz ..."
Push-Location $raiz
try {
  tar --exclude=node_modules --exclude=dist --exclude=.env --exclude=.claude --exclude='*.log' -czf $pacote .
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao empacotar o projeto (tar).' }
}
finally {
  Pop-Location
}
$tamanho = [math]::Round((Get-Item $pacote).Length / 1KB)
Write-Host "Pacote: $tamanho KB"

Write-Host "Enviando para $Servidor ..."
scp $pacote "${Servidor}:/tmp/aquanivel-deploy.tgz"
if ($LASTEXITCODE -ne 0) { throw 'Falha no scp. Confira o endereço e o acesso SSH.' }

$remoto = "mkdir -p ~/$Pasta && tar -xzf /tmp/aquanivel-deploy.tgz -C ~/$Pasta && rm /tmp/aquanivel-deploy.tgz"
if (-not $SemSubir) {
  $remoto += " && cd ~/$Pasta && sh deploy/atualizar.sh"
}

ssh -t $Servidor $remoto
if ($LASTEXITCODE -ne 0) { throw "Falha na VPS (código $LASTEXITCODE). Veja a mensagem acima." }

Remove-Item $pacote -ErrorAction SilentlyContinue
Write-Host 'Concluído.'
