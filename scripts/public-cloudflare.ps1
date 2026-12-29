param(
    [int]$Port = 5246,
    [switch]$SkipBuild,
    [string]$TunnelToken = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$FrontendDir = Join-Path $RepoRoot "frontend"
$BackendDir = Join-Path $RepoRoot "backend\QTNSHRM"
$WwwRootDir = Join-Path $BackendDir "wwwroot"
$DistBrowserDir = Join-Path $FrontendDir "dist\frontend\browser"

Write-Host "=== QTNSHRM Public Launcher (Single-Port + Cloudflare Tunnel) ===" -ForegroundColor Cyan

# 1. Build Frontend production & sync into Backend wwwroot (preserve wwwroot/uploads)
if (-not $SkipBuild) {
    Write-Host "[1/3] Dang build Angular Frontend (production)..." -ForegroundColor Yellow
    Push-Location $FrontendDir
    try {
        npx ng build --configuration production
        if ($LASTEXITCODE -ne 0) { throw "Angular build that bai." }
    } finally {
        Pop-Location
    }

    if (-not (Test-Path $DistBrowserDir)) {
        throw "Khong tim thay thu muc build: $DistBrowserDir"
    }

    New-Item -ItemType Directory -Force -Path $WwwRootDir | Out-Null
    Get-ChildItem -Path $WwwRootDir -Force | Where-Object { $_.Name -ne "uploads" } | Remove-Item -Recurse -Force
    Copy-Item -Path (Join-Path $DistBrowserDir "*") -Destination $WwwRootDir -Recurse -Force
    Write-Host "Da dong bo Frontend vao $WwwRootDir (giu nguyen thu muc uploads)." -ForegroundColor Green
} else {
    Write-Host "[1/3] Bo qua build Frontend (-SkipBuild)." -ForegroundColor DarkGray
}

# 2. Check cloudflared
$cloudflared = Get-Command cloudflared -ErrorAction SilentlyContinue
if (-not $cloudflared) {
    $fallbackPath = Join-Path $env:ProgramFiles "cloudflared\cloudflared.exe"
    if (Test-Path $fallbackPath) {
        $cloudflared = $fallbackPath
    } else {
        Write-Host "Chua cai cloudflared! Hay chay lenh sau roi chay lai script:" -ForegroundColor Red
        Write-Host "  winget install --id Cloudflare.cloudflared --accept-source-agreements --accept-package-agreements" -ForegroundColor White
        exit 1
    }
} else {
    $cloudflared = $cloudflared.Source
}

# 3. Start Backend if port is not already listening
$listening = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if (-not $listening) {
    Write-Host "[2/3] Dang khoi dong Backend .NET 8 tren http://localhost:$Port ..." -ForegroundColor Yellow
    Start-Process -FilePath "dotnet" -ArgumentList "run", "--configuration", "Release", "--urls", "http://localhost:$Port" -WorkingDirectory $BackendDir
    Write-Host "Cho Backend san sang (/health)..." -ForegroundColor DarkGray
    $ready = $false
    for ($i = 0; $i -lt 45; $i++) {
        Start-Sleep -Seconds 2
        try {
            $resp = Invoke-WebRequest -Uri "http://localhost:$Port/health" -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200) { $ready = $true; break }
        } catch {}
    }
    if (-not $ready) {
        Write-Host "Canh bao: Backend chua phan hoi /health sau 90s, van tiep tuc mo tunnel..." -ForegroundColor DarkYellow
    } else {
        Write-Host "Backend da san sang tai http://localhost:$Port" -ForegroundColor Green
    }
} else {
    Write-Host "[2/3] Backend dang chay san tren cong $Port." -ForegroundColor Green
}

# 4. Open Cloudflare Tunnel
Write-Host "[3/3] Dang mo Cloudflare Tunnel..." -ForegroundColor Cyan
if (-not [string]::IsNullOrWhiteSpace($TunnelToken)) {
    & $cloudflared tunnel run --token $TunnelToken
} else {
    Write-Host "Che do Quick Tunnel (mien phi, khong can ten mien). Link HTTPS se hien ben duoi:" -ForegroundColor Green
    & $cloudflared tunnel --url "http://localhost:$Port"
}
