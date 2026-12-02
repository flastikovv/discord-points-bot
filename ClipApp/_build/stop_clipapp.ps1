# Перед обновлением закрываем запущенный ClipApp, иначе он продолжит работать со старым кодом.
param([string]$Dir)
try {
  $p = [int](Get-Content -Path (Join-Path $Dir 'data\port.txt') -ErrorAction Stop | Select-Object -First 1)
} catch { exit 0 }
if (-not $p) { exit 0 }
try { Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$p/api/quit" -Body '{}' -ContentType 'application/json' -TimeoutSec 3 | Out-Null } catch { }
Start-Sleep -Milliseconds 1200
Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
exit 0
