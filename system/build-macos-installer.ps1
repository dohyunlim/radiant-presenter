# ==============================================================================
# Radiant Presenter — Windows -> GitHub Actions Cloud macOS (.dmg) 1-Click Builder
# ==============================================================================
# Builds Universal macOS Installer (Apple Silicon M1~M4 + Intel: *.dmg & *.app)
# on GitHub's official macos-latest runner and downloads the finished .dmg
# directly into ..\installer\Radiant Presenter_<version>_universal.dmg
# ==============================================================================

param(
    [string]$Repo = "dohyunlim/radiant-presenter",
    [string]$Branch = "macos-installer",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

$SystemDir       = Split-Path -Parent $MyInvocation.MyCommand.Path
$WorkspaceRoot   = Split-Path -Parent $SystemDir
$InstallerDir    = Join-Path $WorkspaceRoot "installer"
$WorkflowAbsPath = Join-Path $WorkspaceRoot ".github\workflows\build-macos.yml"
$MacConfAbsPath  = Join-Path $SystemDir "src-tauri\tauri.macos.conf.json"
$PkgJsonPath     = Join-Path $SystemDir "package.json"

function Get-GitHubHttpsTokenFromGitCredential {
    $gitCmd = Get-Command git -ErrorAction SilentlyContinue
    if (-not $gitCmd) { return $null }
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $gitCmd.Source
        $psi.Arguments = "credential fill"
        $psi.RedirectStandardInput = $true
        $psi.RedirectStandardOutput = $true
        $psi.RedirectStandardError = $true
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true

        $proc = [System.Diagnostics.Process]::Start($psi)
        $proc.StandardInput.Write("protocol=https`nhost=github.com`n`n")
        $proc.StandardInput.Close()
        $stdout = $proc.StandardOutput.ReadToEnd()
        $null = $proc.StandardError.ReadToEnd()
        $proc.WaitForExit(8000) | Out-Null

        if ($proc.ExitCode -ne 0 -or [string]::IsNullOrWhiteSpace($stdout)) { return $null }
        foreach ($line in ($stdout -split "`r?`n")) {
            if ($line -match '^password=(.+)$') {
                $tok = $Matches[1].Trim()
                if (-not [string]::IsNullOrWhiteSpace($tok)) { return $tok }
            }
        }
    } catch {
        return $null
    }
    return $null
}

function Write-Utf8NoBom {
    param([string]$FilePath, [string]$Content)
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($FilePath, $Content, $utf8NoBom)
}

function Invoke-GitHubRest {
    param(
        [string]$Method,
        [string]$Url,
        [string]$Token,
        [string]$JsonBody = "",
        [string]$OutFile = ""
    )
    $curlExe = Join-Path $env:SystemRoot "System32\curl.exe"
    $guid = [guid]::NewGuid().ToString("N")
    $cfgPath  = Join-Path $env:TEMP "radiant_mac_cfg_$guid.txt"
    $respPath = if ($OutFile) { $OutFile } else { Join-Path $env:TEMP "radiant_mac_resp_$guid.json" }
    $bodyPath = Join-Path $env:TEMP "radiant_mac_body_$guid.json"

    try {
        $escapedTok = $Token.Replace('\', '\\').Replace('"', '\"')
        $cfgLines = @(
            "silent",
            "show-error",
            "location",
            "header = `"Authorization: Bearer $escapedTok`"",
            "header = `"Accept: application/vnd.github+json`"",
            "header = `"X-GitHub-Api-Version: 2022-11-28`"",
            "header = `"User-Agent: Radiant-macOS-Builder`""
        )
        if ($JsonBody) {
            $cfgLines += "header = `"Content-Type: application/json; charset=utf-8`""
        }
        Write-Utf8NoBom -FilePath $cfgPath -Content (($cfgLines -join "`n") + "`n")

        $curlArgs = @("--max-time", "600", "-X", $Method, "-K", $cfgPath, "-o", $respPath, "-w", "%{http_code}")
        if ($JsonBody) {
            Write-Utf8NoBom -FilePath $bodyPath -Content $JsonBody
            $curlArgs += @("--data-binary", "@$bodyPath")
        }
        $curlArgs += $Url

        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        $statusRaw = & $curlExe @curlArgs 2>&1
        $ErrorActionPreference = $prevEap

        $httpCode = 0
        [void][int]::TryParse((($statusRaw | Out-String).Trim() -split "`r?`n")[-1].Trim(), [ref]$httpCode)
        $bodyText = if ((-not $OutFile) -and (Test-Path -LiteralPath $respPath)) {
            Get-Content -LiteralPath $respPath -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
        } else { "" }

        return [pscustomobject]@{
            HttpCode = $httpCode
            Body     = $bodyText
        }
    } finally {
        foreach ($tmp in @($cfgPath, $bodyPath)) {
            if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
        }
        if ((-not $OutFile) -and (Test-Path -LiteralPath $respPath)) {
            Remove-Item -LiteralPath $respPath -Force -ErrorAction SilentlyContinue
        }
    }
}

Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host " [Radiant macOS Builder] macOS Universal (.dmg) 원클릭 빌더" -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor Cyan

foreach ($req in @($WorkflowAbsPath, $MacConfAbsPath, $PkgJsonPath)) {
    if (-not (Test-Path -LiteralPath $req)) {
        throw "필수 macOS 빌드 설정 파일이 없습니다: $req"
    }
}

$Version = (Get-Content -LiteralPath $PkgJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json).version
$Token = Get-GitHubHttpsTokenFromGitCredential
$HasAuth = -not [string]::IsNullOrWhiteSpace($Token)

Write-Host ("  -> 대상 버전       : v{0}" -f $Version) -ForegroundColor Green
Write-Host ("  -> 대상 아키텍처   : Universal (Apple Silicon M1~M4 + Intel 통합 .dmg)" ) -ForegroundColor Gray
Write-Host ("  -> GitHub 저장소   : {0} (브랜치: {1})" -f $Repo, $Branch) -ForegroundColor Gray
Write-Host ("  -> GitHub 인증 상태: {0}" -f ($(if ($HasAuth) { "인증 준비됨 (git credential)" } else { "미인증 (git 로그인 필요)" }))) -ForegroundColor Gray

if ($DryRun) {
    $Token = $null
    Write-Host "`n[DRY-RUN] macOS 빌드 워크플로 및 인증 점검 완료 (원격 푸시는 수행하지 않았습니다)." -ForegroundColor Cyan
    Write-Host ("  -> 생성될 설치 파일 경로: {0}" -f (Join-Path $InstallerDir "Radiant Presenter_${Version}_universal.dmg")) -ForegroundColor Green
    exit 0
}

if (-not $HasAuth) {
    throw "GitHub HTTPS 인증 정보를 찾을 수 없습니다. 먼저 git push 로그인이 되어 있는지 확인해 주세요."
}

# 1. Push snapshot commit to dedicated branch ($Branch) without touching local working tree or main branch
Write-Host "`n[1/3] macOS 빌드 소스를 원격 브랜치($Branch)로 동기화하여 클라우드 빌드를 트리거합니다..." -ForegroundColor Yellow
$commitSha = ""
$pushStartUtc = (Get-Date).ToUniversalTime().AddSeconds(-15)
Push-Location $WorkspaceRoot
try {
    $tempIdx = Join-Path $env:TEMP ("radiant_git_idx_" + [guid]::NewGuid().ToString("N"))
    try {
        $origIdx = Join-Path $WorkspaceRoot ".git\index"
        if (Test-Path -LiteralPath $origIdx) {
            Copy-Item -LiteralPath $origIdx -Destination $tempIdx -Force
        }
        $env:GIT_INDEX_FILE = $tempIdx
        & git add -A .github/workflows/build-macos.yml system/
        $treeSha = (& git write-tree).Trim()
        $parentSha = (& git rev-parse HEAD).Trim()
        $buildStamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd-HHmmss")
        $commitSha = (& git commit-tree $treeSha -p $parentSha -m "chore(macos): build Radiant Presenter v$Version Universal macOS DMG [$buildStamp]").Trim()
    } finally {
        Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $tempIdx) { Remove-Item -LiteralPath $tempIdx -Force -ErrorAction SilentlyContinue }
    }

    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $pushOut = & git push origin "${commitSha}:refs/heads/${Branch}" --force 2>&1
    $pushExit = $LASTEXITCODE
    $ErrorActionPreference = $prevEap
    if ($pushExit -ne 0) {
        throw "원격 브랜치($Branch) 푸시에 실패했습니다:`n$($pushOut | Out-String)"
    }
    Write-Host ("  -> 커밋 {0} 푸시 완료 (로컬 main 브랜치는 변경되지 않음)" -f $commitSha.Substring(0, 8)) -ForegroundColor Green
} finally {
    Pop-Location
}

# 2. Poll workflow run for $commitSha until completed
Write-Host "[2/3] GitHub Actions macos-latest 클라우드 러너에서 Universal .dmg 빌드 중 (약 4~7분 소요)..." -ForegroundColor Yellow
$runId = $null
$lastStatusLine = ""
for ($attempt = 0; $attempt -lt 120; $attempt++) {
    Start-Sleep -Seconds 10
    $runsResp = Invoke-GitHubRest -Method "GET" -Url "https://api.github.com/repos/$Repo/actions/runs?branch=$Branch&per_page=10" -Token $Token
    if ($runsResp.HttpCode -eq 200 -and $runsResp.Body) {
        $runsJson = $runsResp.Body | ConvertFrom-Json
        $matchedRun = $runsJson.workflow_runs | Where-Object { $_.head_sha -eq $commitSha } | Select-Object -First 1
        if (-not $matchedRun) {
            $matchedRun = $runsJson.workflow_runs | Where-Object {
                ([DateTime]::Parse($_.created_at).ToUniversalTime()) -ge $pushStartUtc
            } | Select-Object -First 1
        }
        if ($matchedRun) {
            $runId = $matchedRun.id
            $curConclusion = if ($matchedRun.conclusion) { $matchedRun.conclusion } else { "진행 중" }
            $statusLine = "  -> [Run #$runId] 상태: $($matchedRun.status) ($curConclusion)"
            if ($statusLine -ne $lastStatusLine) {
                Write-Host "$statusLine — $($matchedRun.html_url)" -ForegroundColor Gray
                $lastStatusLine = $statusLine
            }
            if ($matchedRun.status -eq "completed") {
                if ($matchedRun.conclusion -ne "success") {
                    # Fetch failed job steps for clear diagnostics
                    $jobsResp = Invoke-GitHubRest -Method "GET" -Url "https://api.github.com/repos/$Repo/actions/runs/$runId/jobs" -Token $Token
                    $failDetail = ""
                    if ($jobsResp.HttpCode -eq 200 -and $jobsResp.Body) {
                        $jobsObj = $jobsResp.Body | ConvertFrom-Json
                        foreach ($j in $jobsObj.jobs) {
                            foreach ($st in $j.steps) {
                                if ($st.conclusion -eq "failure") {
                                    $failDetail += "`n  - 실패 단계: $($st.name)"
                                }
                            }
                        }
                    }
                    throw "macOS 클라우드 빌드가 실패했습니다 ($($matchedRun.conclusion)).$failDetail`n로그: $($matchedRun.html_url)"
                }
                break
            }
        }
    }
}

if (-not $runId) {
    throw "macOS 빌드 실행을 확인하지 못했습니다. GitHub Actions 활성화 여부를 확인해 주세요: https://github.com/$Repo/actions"
}

# 3. Download artifact ZIP and extract Universal .dmg into installer\
Write-Host "[3/3] 완성된 macOS Universal .dmg 설치 패키지 다운로드 중..." -ForegroundColor Yellow
$artsResp = Invoke-GitHubRest -Method "GET" -Url "https://api.github.com/repos/$Repo/actions/runs/$runId/artifacts" -Token $Token
$artsObj = $artsResp.Body | ConvertFrom-Json
$macArt = $artsObj.artifacts | Where-Object { $_.name -eq "Radiant-Presenter-macOS-Universal" } | Select-Object -First 1
if (-not $macArt) {
    throw "빌드 아티팩트(Radiant-Presenter-macOS-Universal)를 찾을 수 없습니다."
}

if (-not (Test-Path -LiteralPath $InstallerDir)) {
    New-Item -ItemType Directory -Path $InstallerDir -Force | Out-Null
}
$tmpZip = Join-Path $env:TEMP "Radiant_macOS_${Version}_artifact.zip"
$tmpExtract = Join-Path $env:TEMP ("Radiant_macOS_extract_" + [guid]::NewGuid().ToString("N"))
try {
    $dlResp = Invoke-GitHubRest -Method "GET" -Url $macArt.archive_download_url -Token $Token -OutFile $tmpZip
    if ($dlResp.HttpCode -lt 200 -or $dlResp.HttpCode -ge 300 -or (-not (Test-Path -LiteralPath $tmpZip))) {
        throw "아티팩트 다운로드 실패 (HTTP $($dlResp.HttpCode))"
    }
    Expand-Archive -LiteralPath $tmpZip -DestinationPath $tmpExtract -Force
    # Clean older version universal.dmg / universal.app.tar.gz files so installer\ never holds stale versions
    Get-ChildItem -LiteralPath $InstallerDir -Filter "*_universal.dmg" -File -ErrorAction SilentlyContinue | ForEach-Object {
        if ($_.Name -ne "Radiant Presenter_${Version}_universal.dmg") {
            Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
        }
    }
    Get-ChildItem -LiteralPath $InstallerDir -Filter "*_universal.app.tar.gz" -File -ErrorAction SilentlyContinue | ForEach-Object {
        if ($_.Name -ne "Radiant Presenter_${Version}_universal.app.tar.gz") {
            Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
        }
    }
    $MacSubDir = Join-Path $InstallerDir "맥용"
    if (Test-Path -LiteralPath $MacSubDir) {
        Get-ChildItem -LiteralPath $MacSubDir -Filter "*_universal.*" -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
    }
    Get-ChildItem -LiteralPath $tmpExtract -File | ForEach-Object {
        $destFile = Join-Path $InstallerDir $_.Name
        Copy-Item -LiteralPath $_.FullName -Destination $destFile -Force
        if (Test-Path -LiteralPath $MacSubDir) {
            Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $MacSubDir $_.Name) -Force
        }
        Write-Host ("  -> 저장 완료: {0} ({1:N2} MB)" -f $destFile, ($_.Length / 1MB)) -ForegroundColor Green
    }
} finally {
    $Token = $null
    if (Test-Path -LiteralPath $tmpZip) { Remove-Item -LiteralPath $tmpZip -Force -ErrorAction SilentlyContinue }
    if (Test-Path -LiteralPath $tmpExtract) { Remove-Item -LiteralPath $tmpExtract -Recurse -Force -ErrorAction SilentlyContinue }
}

Write-Host "`n==============================================================" -ForegroundColor Cyan
Write-Host " [완료] macOS 배포용 설치 파일(.dmg) 다운로드가 완료되었습니다!" -ForegroundColor Green
Write-Host (" 폴더: {0}" -f $InstallerDir) -ForegroundColor Green
Write-Host "==============================================================" -ForegroundColor Cyan
