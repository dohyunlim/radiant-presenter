# ==============================================================================
# Radiant Presenter — 1-Click Release Build & GitHub Releases Publisher
# ==============================================================================
# Usage Examples:
#   .\system\publish-release.ps1 -Version 0.2.0 -Notes "예배 자막 안정성 및 기능 개선"
#   .\system\publish-release.ps1 -Version 0.2.0 -Repo "dohyunlim/radiant-presenter" -Notes "패치 내역"
#   .\system\publish-release.ps1 -Version 0.2.0 -SkipUpload
#   .\system\publish-release.ps1 -Version 0.2.0 -DryRun
# ==============================================================================

param(
    [string]$Version = "",
    [string]$Repo = "dohyunlim/radiant-presenter",
    [string]$Notes = "기능 개선 및 안정성 패치",
    [switch]$SkipUpload,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

# Ensure Cargo toolchain is available in PATH for tauri build
$UserCargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
if ((Test-Path -LiteralPath $UserCargoBin) -and ($env:PATH -notlike "*$UserCargoBin*")) {
    $env:PATH = "$UserCargoBin;$env:PATH"
}

$SystemDir            = Split-Path -Parent $MyInvocation.MyCommand.Path
$WorkspaceRoot        = Split-Path -Parent $SystemDir
$InstallerDir         = Join-Path $WorkspaceRoot "installer"
$PackageJsonPath      = Join-Path $SystemDir "package.json"
$TauriConfPath        = Join-Path $SystemDir "src-tauri\tauri.conf.json"
$CargoTomlPath        = Join-Path $SystemDir "src-tauri\Cargo.toml"
$UpdateConfigPath     = Join-Path $SystemDir "src-tauri\update-config.json"
$RootUpdateConfigPath = Join-Path $WorkspaceRoot "update-config.json"
$RuntimeLocalCfgPath  = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA "Radiant Presenter\update-config.json" } else { "" }
$VerifyHarnessPath    = Join-Path $SystemDir "verify-harness.ps1"

function Write-Utf8NoBom {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $true)][string]$Content
    )
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($FilePath, $Content, $utf8NoBom)
}

function Normalize-GitHubRepo {
    param([string]$Raw)
    if ([string]::IsNullOrWhiteSpace($Raw)) {
        return ""
    }
    $s = $Raw.Trim().Trim('"', "'").Trim()
    if ([string]::IsNullOrWhiteSpace($s)) {
        return ""
    }
    $s = ($s -split '[\?#]')[0].Trim().TrimEnd('/')
    if ([string]::IsNullOrWhiteSpace($s)) {
        return ""
    }

    $fromGhUrl = $false
    foreach ($prefix in @(
        "https://www.github.com/",
        "http://www.github.com/",
        "https://github.com/",
        "http://github.com/",
        "www.github.com/",
        "github.com/",
        "git@github.com:"
    )) {
        if ($s.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
            $s = $s.Substring($prefix.Length)
            $fromGhUrl = $true
            break
        }
    }

    $s = $s.Trim('/')
    $parts = @($s -split '/' | Where-Object { $_ -ne "" })
    if ($parts.Count -lt 2) {
        return ""
    }
    if ($parts.Count -gt 2 -and (-not $fromGhUrl) -and ($parts[2] -ne "releases")) {
        return ""
    }

    $owner = $parts[0].Trim()
    $repoName = $parts[1].Trim()
    if ($repoName.EndsWith(".git", [System.StringComparison]::OrdinalIgnoreCase)) {
        $repoName = $repoName.Substring(0, $repoName.Length - 4)
    }

    if ($owner -in @(".", "..") -or $repoName -in @(".", "..")) {
        return ""
    }
    if ($owner -match '^[A-Za-z0-9_.-]+$' -and $repoName -match '^[A-Za-z0-9_.-]+$') {
        return "$owner/$repoName"
    }
    return ""
}

function Resolve-GhCliPath {
    $cmd = Get-Command gh -ErrorAction SilentlyContinue
    if ($cmd) {
        return $cmd.Source
    }
    foreach ($candidate in @(
        "C:\Program Files\GitHub CLI\gh.exe",
        (Join-Path $env:LOCALAPPDATA "Programs\GitHub CLI\gh.exe")
    )) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) {
            return $candidate
        }
    }
    return $null
}

function Get-GitHubHttpsTokenFromGitCredential {
    $gitCmd = Get-Command git -ErrorAction SilentlyContinue
    if (-not $gitCmd) {
        return $null
    }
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

        if ($proc.ExitCode -ne 0 -or [string]::IsNullOrWhiteSpace($stdout)) {
            return $null
        }
        foreach ($rawLine in ($stdout -split "`r?`n")) {
            if ($rawLine -match '^password=(.+)$') {
                $tok = $Matches[1].Trim()
                if (-not [string]::IsNullOrWhiteSpace($tok)) {
                    return $tok
                }
            }
        }
    } catch {
        return $null
    }
    return $null
}

function Invoke-GitHubApiCurl {
    param(
        [Parameter(Mandatory = $true)][string]$Method,
        [Parameter(Mandatory = $true)][string]$Url,
        [Parameter(Mandatory = $true)][string]$Token,
        [string]$JsonBody = "",
        [string]$BinaryFilePath = "",
        [string]$ContentType = "application/json; charset=utf-8"
    )

    $curlCmd = Get-Command curl.exe -ErrorAction SilentlyContinue
    $curlExe = if ($curlCmd) { $curlCmd.Source } else { Join-Path $env:SystemRoot "System32\curl.exe" }
    if (-not (Test-Path -LiteralPath $curlExe)) {
        throw "Windows 기본 curl.exe를 찾을 수 없습니다: $curlExe"
    }

    $guid = [guid]::NewGuid().ToString("N")
    $cfgPath  = Join-Path $env:TEMP "radiant_gh_cfg_$guid.txt"
    $respPath = Join-Path $env:TEMP "radiant_gh_resp_$guid.json"
    $bodyPath = Join-Path $env:TEMP "radiant_gh_body_$guid.json"

    $pushedDir = $false
    try {
        # Write Authorization header ONLY inside temporary config file so token NEVER appears on process CLI!
        $escapedTok = $Token.Replace('\', '\\').Replace('"', '\"')
        $cfgLines = @(
            "silent"
            "show-error"
            "location"
            "header = `"Authorization: Bearer $escapedTok`""
            "header = `"Accept: application/vnd.github+json`""
            "header = `"X-GitHub-Api-Version: 2022-11-28`""
            "header = `"User-Agent: Radiant-Release-Publisher`""
        )
        if (-not [string]::IsNullOrEmpty($JsonBody) -or -not [string]::IsNullOrEmpty($BinaryFilePath)) {
            $cfgLines += "header = `"Content-Type: $ContentType`""
        }
        Write-Utf8NoBom -FilePath $cfgPath -Content (($cfgLines -join "`n") + "`n")

        $curlArgs = @(
            "--max-time", "600",
            "-X", $Method,
            "-K", $cfgPath,
            "-o", $respPath,
            "-w", "%{http_code}"
        )

        if (-not [string]::IsNullOrEmpty($BinaryFilePath)) {
            if (-not (Test-Path -LiteralPath $BinaryFilePath)) {
                throw "업로드할 파일을 찾을 수 없습니다: $BinaryFilePath"
            }
            $assetDir  = Split-Path -Parent $BinaryFilePath
            $assetLeaf = Split-Path -Leaf $BinaryFilePath
            Push-Location -LiteralPath $assetDir
            $pushedDir = $true
            $curlArgs += @("--data-binary", "@$assetLeaf")
        } elseif (-not [string]::IsNullOrEmpty($JsonBody)) {
            Write-Utf8NoBom -FilePath $bodyPath -Content $JsonBody
            $curlArgs += @("--data-binary", "@$bodyPath")
        }

        $curlArgs += $Url

        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        $statusRaw = & $curlExe @curlArgs 2>&1
        $curlExit = $LASTEXITCODE
        $ErrorActionPreference = $prevEap

        $httpCode = 0
        $statusStr = (($statusRaw | Out-String).Trim() -split "`r?`n")[-1].Trim()
        [void][int]::TryParse($statusStr, [ref]$httpCode)

        $respText = ""
        if (Test-Path -LiteralPath $respPath) {
            $respText = Get-Content -LiteralPath $respPath -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
        }

        return [pscustomobject]@{
            HttpCode = $httpCode
            ExitCode = $curlExit
            Body     = $respText
        }
    } finally {
        if ($pushedDir) {
            Pop-Location
        }
        foreach ($tmpFile in @($cfgPath, $respPath, $bodyPath)) {
            if (Test-Path -LiteralPath $tmpFile) {
                Remove-Item -LiteralPath $tmpFile -Force -ErrorAction SilentlyContinue
            }
        }
    }
}

Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host " [Radiant Release Publisher] 원클릭 새 버전 빌드 및 배포 도구" -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor Cyan

# 1. Validate $Version
$CleanVersion = $Version.Trim()
if ($CleanVersion.StartsWith("v") -or $CleanVersion.StartsWith("V")) {
    $CleanVersion = $CleanVersion.Substring(1).Trim()
}
if ($CleanVersion -notmatch '^\d+\.\d+\.\d+$') {
    Write-Host "[오류] 올바른 버전 번호(-Version 예: 0.1.1)를 입력해 주세요. (입력값: '$Version')" -ForegroundColor Red
    Write-Host "사용 예시: .\system\publish-release.ps1 -Version 0.1.1 -Repo `"church-name/radiant-presenter`" -Notes `"패치 내역`"" -ForegroundColor Yellow
    exit 1
}
$Version = $CleanVersion

# 2. Validate Required Project Paths
foreach ($reqPath in @($PackageJsonPath, $TauriConfPath, $CargoTomlPath, $UpdateConfigPath, $VerifyHarnessPath)) {
    if (-not (Test-Path -LiteralPath $reqPath)) {
        Write-Host "[오류] 필수 프로젝트 파일을 찾을 수 없습니다: $reqPath" -ForegroundColor Red
        exit 1
    }
}

# 3. Validate / Resolve GitHub Repository
$ProvidedRepoProvided = -not [string]::IsNullOrWhiteSpace($Repo)
$EffectiveRepo = ""
if ($ProvidedRepoProvided) {
    $EffectiveRepo = Normalize-GitHubRepo -Raw $Repo
    if ([string]::IsNullOrWhiteSpace($EffectiveRepo)) {
        Write-Host "[오류] 올바른 GitHub 저장소 형식이 아닙니다: '$Repo' (예: church-name/radiant-presenter)" -ForegroundColor Red
        exit 1
    }
} else {
    try {
        $ExistingCfg = Get-Content -LiteralPath $UpdateConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($ExistingCfg -and $ExistingCfg.github_repo) {
            $EffectiveRepo = Normalize-GitHubRepo -Raw ([string]$ExistingCfg.github_repo)
        }
    } catch {
        $EffectiveRepo = ""
    }
    if ([string]::IsNullOrWhiteSpace($EffectiveRepo)) {
        $EffectiveRepo = "dohyunlim/radiant-presenter"
    }
}

# 4. Check Toolchain & GitHub CLI Status
$NpxCmd = Get-Command npx.cmd -ErrorAction SilentlyContinue
$CargoCmd = Get-Command cargo -ErrorAction SilentlyContinue
if (-not $NpxCmd) {
    Write-Host "[오류] Node.js (npx.cmd)를 찾을 수 없습니다." -ForegroundColor Red
    exit 1
}
if (-not $CargoCmd) {
    Write-Host "[오류] Rust (cargo)를 찾을 수 없습니다." -ForegroundColor Red
    exit 1
}

$GhPath = Resolve-GhCliPath
$GhAuthenticated = $false
if ($GhPath) {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    & $GhPath auth status *> $null
    if ($LASTEXITCODE -eq 0) {
        $GhAuthenticated = $true
    }
    $ErrorActionPreference = $prevEap
}

$GitHubTokenInMem = $null
if (-not $GhAuthenticated) {
    $GitHubTokenInMem = Get-GitHubHttpsTokenFromGitCredential
}
$HasGitCredentialAuth = -not [string]::IsNullOrWhiteSpace($GitHubTokenInMem)

$PkgCurrent = (Get-Content -LiteralPath $PackageJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json).version
$PortableDestPath = Join-Path $WorkspaceRoot "Radiant Presenter.exe"
$SetupFileName = "Radiant Presenter_${Version}_x64-setup.exe"
$SetupDestPath = Join-Path $InstallerDir $SetupFileName
$ZipFileName = "Radiant Presenter_${Version}_x64-setup.zip"
$ZipDestPath = Join-Path $InstallerDir $ZipFileName
$LatestJsonPath = Join-Path $InstallerDir "latest.json"

Write-Host ("  -> 현재 버전      : v{0}" -f $PkgCurrent) -ForegroundColor Gray
Write-Host ("  -> 배포 대상 버전 : v{0}" -f $Version) -ForegroundColor Green
Write-Host ("  -> GitHub 저장소  : {0}" -f ($(if ($EffectiveRepo) { $EffectiveRepo } else { "(미설정 — 로컬 빌드 전용)" }))) -ForegroundColor Gray
Write-Host ("  -> 릴리스 노트    : {0}" -f $Notes) -ForegroundColor Gray
Write-Host ("  -> 업로드 인증    : {0}" -f ($(if ($GhAuthenticated) { "GitHub CLI 인증됨 ($GhPath)" } elseif ($HasGitCredentialAuth) { "GitHub REST API 자동 인증 준비됨 (git credential)" } elseif ($GhPath) { "GitHub CLI 설치됨 (로그인 필요)" } else { "로컬 빌드 후 수동 업로드 안내 제공" }))) -ForegroundColor Gray

if ($DryRun) {
    $GitHubTokenInMem = $null
    Write-Host "`n[DRY-RUN] 설정 및 경로 검증이 완료되었습니다 (파일 버전은 변경하지 않았습니다)." -ForegroundColor Cyan
    Write-Host ("  -> 예정 포터블 실행 파일 : {0}" -f $PortableDestPath) -ForegroundColor Gray
    Write-Host ("  -> 예정 설치 파일        : {0}" -f $SetupDestPath) -ForegroundColor Gray
    Write-Host ("  -> 예정 설치 압축 패키지 : {0}" -f $ZipDestPath) -ForegroundColor Gray
    Write-Host ("  -> 예정 메타데이터       : {0}" -f $LatestJsonPath) -ForegroundColor Gray
    Write-Host "[PASS] publish-release.ps1 DryRun 검증 통과!" -ForegroundColor Green
    exit 0
}

# 5. Save Normalized Repo Config BEFORE Building (Pre-configures Installer & Portable Binary)
if ($ProvidedRepoProvided) {
    $CfgJson = "{`n  `"github_repo`": `"$EffectiveRepo`"`n}`n"
    Write-Utf8NoBom -FilePath $UpdateConfigPath -Content $CfgJson
    if ($RuntimeLocalCfgPath -and (Test-Path -LiteralPath $RuntimeLocalCfgPath)) {
        Write-Utf8NoBom -FilePath $RuntimeLocalCfgPath -Content $CfgJson
    }
    if (Test-Path -LiteralPath $RootUpdateConfigPath) {
        Write-Utf8NoBom -FilePath $RootUpdateConfigPath -Content $CfgJson
    }
    Write-Host "`n[1/6] GitHub 배포 저장소 설정 반영 완료: $EffectiveRepo" -ForegroundColor Green
} else {
    Write-Host "`n[1/6] 기존 GitHub 배포 저장소 설정 유지" -ForegroundColor Gray
}

# 6. Bump Version in package.json, tauri.conf.json, and Cargo.toml ([package] only)
Write-Host "[2/6] 버전 번호 업데이트 중 (v$Version)..." -ForegroundColor Yellow

$JsonVerRegex = [regex]::new('("version"\s*:\s*")([^"]+)(")')

$PkgRaw = Get-Content -LiteralPath $PackageJsonPath -Raw -Encoding UTF8
$PkgUpdated = $JsonVerRegex.Replace($PkgRaw, "`${1}$Version`${3}", 1)
Write-Utf8NoBom -FilePath $PackageJsonPath -Content $PkgUpdated

$TauriRaw = Get-Content -LiteralPath $TauriConfPath -Raw -Encoding UTF8
$TauriUpdated = $JsonVerRegex.Replace($TauriRaw, "`${1}$Version`${3}", 1)
Write-Utf8NoBom -FilePath $TauriConfPath -Content $TauriUpdated

$CargoRaw = Get-Content -LiteralPath $CargoTomlPath -Raw -Encoding UTF8
$CargoPkgVerRegex = [regex]::new('(?ms)(\A.*?^\s*\[package\][^\[]*?^\s*version\s*=\s*")([^"]+)(")')
if (-not $CargoPkgVerRegex.IsMatch($CargoRaw)) {
    Write-Host "[오류] Cargo.toml의 [package] 섹션에서 version 항목을 찾을 수 없습니다." -ForegroundColor Red
    exit 1
}
$CargoUpdated = $CargoPkgVerRegex.Replace($CargoRaw, "`${1}$Version`${3}", 1)
Write-Utf8NoBom -FilePath $CargoTomlPath -Content $CargoUpdated

Write-Host "  -> package.json, tauri.conf.json, Cargo.toml 버전 동기화 완료 (v$Version)" -ForegroundColor Green

# 7. Run 4-Stage Automated Verification Harness
Write-Host "`n[3/6] 4단계 무결성 검증 파이프라인(verify-harness.ps1) 실행 중..." -ForegroundColor Yellow
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $VerifyHarnessPath
if ($LASTEXITCODE -ne 0) {
    Write-Host "[실패] 무결성 검증(verify-harness.ps1)을 통과하지 못해 배포 빌드를 중단합니다." -ForegroundColor Red
    exit 1
}

# 8. Stop Running App Instances & Build Production NSIS Bundle
Write-Host "`n[4/6] 프로덕션 실행 파일 및 NSIS 설치 프로그램 빌드 중..." -ForegroundColor Yellow
Get-Process "Radiant Presenter" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Get-Process "radiant-temp" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 400

Push-Location $SystemDir
try {
    & npx.cmd tauri build --bundles nsis
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[실패] Tauri 프로덕션 빌드에 실패했습니다." -ForegroundColor Red
        exit 1
    }
} finally {
    Pop-Location
}

# 9. Copy Fresh Portable Binary, NSIS Installer & Write installer\latest.json
Write-Host "`n[5/6] 최신 실행 파일 및 설치 패키지 정리 중..." -ForegroundColor Yellow

$BuiltExeCandidates = @(
    (Join-Path $SystemDir "src-tauri\target\release\Radiant Presenter.exe"),
    (Join-Path $env:USERPROFILE ".cargo\radiant-target\release\Radiant Presenter.exe"),
    (Join-Path $SystemDir "src-tauri\target\release\radiant-temp.exe")
)
$BuiltExeSource = $BuiltExeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Sort-Object { (Get-Item -LiteralPath $_).LastWriteTimeUtc } -Descending | Select-Object -First 1
if (-not $BuiltExeSource) {
    Write-Host "[오류] 빌드된 실행 파일(Radiant Presenter.exe)을 찾을 수 없습니다." -ForegroundColor Red
    exit 1
}

$BuiltSetupCandidates = @(
    (Join-Path $SystemDir "src-tauri\target\release\bundle\nsis\$SetupFileName"),
    (Join-Path $env:USERPROFILE ".cargo\radiant-target\release\bundle\nsis\$SetupFileName")
)
$BuiltSetupSource = $BuiltSetupCandidates | Where-Object { Test-Path -LiteralPath $_ } | Sort-Object { (Get-Item -LiteralPath $_).LastWriteTimeUtc } -Descending | Select-Object -First 1
if (-not $BuiltSetupSource) {
    Write-Host "[오류] 빌드된 NSIS 설치 파일($SetupFileName)을 찾을 수 없습니다." -ForegroundColor Red
    exit 1
}

Copy-Item -LiteralPath $BuiltExeSource -Destination $PortableDestPath -Force

if (-not (Test-Path -LiteralPath $InstallerDir)) {
    New-Item -ItemType Directory -Path $InstallerDir -Force | Out-Null
}

# Remove older *-setup.exe and *-setup.zip files if version changed so installer\ stays clean
Get-ChildItem -LiteralPath $InstallerDir -Filter "*-setup.exe" -File -ErrorAction SilentlyContinue | ForEach-Object {
    if ($_.Name -ne $SetupFileName) {
        Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
    }
}
Get-ChildItem -LiteralPath $InstallerDir -Filter "*-setup.zip" -File -ErrorAction SilentlyContinue | ForEach-Object {
    if ($_.Name -ne $ZipFileName) {
        Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
    }
}

Copy-Item -LiteralPath $BuiltSetupSource -Destination $SetupDestPath -Force

if (Test-Path -LiteralPath $ZipDestPath) {
    Remove-Item -LiteralPath $ZipDestPath -Force -ErrorAction SilentlyContinue
}
Compress-Archive -LiteralPath $SetupDestPath -DestinationPath $ZipDestPath -CompressionLevel Optimal -Force

$PortableSize = (Get-Item -LiteralPath $PortableDestPath).Length
$SetupSize    = (Get-Item -LiteralPath $SetupDestPath).Length
$ZipSize      = (Get-Item -LiteralPath $ZipDestPath).Length
$PublishedIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")

$LatestMetaObj = [ordered]@{
    version              = $Version
    tag                  = "v$Version"
    github_repo          = $EffectiveRepo
    title                = "Radiant Presenter v$Version"
    notes                = $Notes
    published_at         = $PublishedIso
    setup_file           = $SetupFileName
    setup_size_bytes     = $SetupSize
    setup_zip_file       = $ZipFileName
    setup_zip_size_bytes = $ZipSize
    portable_file        = "Radiant Presenter.exe"
    portable_size_bytes  = $PortableSize
}
$LatestMetaJson = ($LatestMetaObj | ConvertTo-Json -Depth 5) + "`n"
Write-Utf8NoBom -FilePath $LatestJsonPath -Content $LatestMetaJson

Write-Host ("  -> 포터블 실행 파일 복사 완료 : {0} ({1:N1} MB)" -f $PortableDestPath, ($PortableSize / 1MB)) -ForegroundColor Green
Write-Host ("  -> NSIS 설치 파일 복사 완료   : {0} ({1:N1} MB)" -f $SetupDestPath, ($SetupSize / 1MB)) -ForegroundColor Green
Write-Host ("  -> 설치 ZIP 패키지 생성 완료  : {0} ({1:N1} MB)" -f $ZipDestPath, ($ZipSize / 1MB)) -ForegroundColor Green
Write-Host ("  -> 릴리스 메타데이터 생성 완료: {0}" -f $LatestJsonPath) -ForegroundColor Green

# 10. Upload to GitHub Releases (gh CLI -> Built-in Git Credential REST API -> Manual Guide)
if ($SkipUpload) {
    $GitHubTokenInMem = $null
    Write-Host "`n[6/6] -SkipUpload 옵션으로 GitHub Releases 업로드를 건너뛰었습니다." -ForegroundColor Cyan
    exit 0
}

Write-Host "`n[6/6] GitHub Releases 자동 게시 확인 중..." -ForegroundColor Yellow
$TagName = "v$Version"
$ReleaseTitle = "Radiant Presenter v$Version"

if ($GhPath -and $GhAuthenticated -and (-not [string]::IsNullOrWhiteSpace($EffectiveRepo))) {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    & $GhPath release view $TagName --repo $EffectiveRepo *> $null
    $TagExists = ($LASTEXITCODE -eq 0)
    $ErrorActionPreference = $prevEap

    if ($TagExists) {
        Write-Host "  -> 기존 릴리스($TagName)가 존재하여 최신 파일로 덮어쓰기 업로드합니다..." -ForegroundColor Yellow
        & $GhPath release upload $TagName $SetupDestPath $PortableDestPath $ZipDestPath $LatestJsonPath --clobber --repo $EffectiveRepo
        if ($LASTEXITCODE -ne 0) {
            Write-Host "[실패] GitHub Release 파일 업로드 중 오류가 발생했습니다." -ForegroundColor Red
            exit 1
        }
        & $GhPath release edit $TagName --repo $EffectiveRepo --title $ReleaseTitle --notes $Notes
    } else {
        & $GhPath release create $TagName $SetupDestPath $PortableDestPath $ZipDestPath $LatestJsonPath `
            --repo $EffectiveRepo `
            --title $ReleaseTitle `
            --notes $Notes
        if ($LASTEXITCODE -ne 0) {
            Write-Host "[실패] GitHub Release 생성 및 업로드 중 오류가 발생했습니다." -ForegroundColor Red
            exit 1
        }
    }

    Write-Host "`n==============================================================" -ForegroundColor Cyan
    Write-Host " [배포 완료] GitHub Releases v$Version 원클릭 업로드 성공! (gh CLI)" -ForegroundColor Green
    Write-Host " 주소: https://github.com/$EffectiveRepo/releases/tag/$TagName" -ForegroundColor Green
    Write-Host " 이제 모든 교회 PC의 Radiant Presenter 업데이트 탭에 새 버전 알림이 자동 표시됩니다!" -ForegroundColor Cyan
    Write-Host "==============================================================" -ForegroundColor Cyan
} elseif ($HasGitCredentialAuth -and (-not [string]::IsNullOrWhiteSpace($EffectiveRepo))) {
    try {
        Write-Host "  -> GitHub REST API (git credential 인증)로 $EffectiveRepo 릴리스($TagName)를 게시합니다..." -ForegroundColor Cyan

        # Determine target_commitish if local .git exists (defaults to "main")
        $TargetCommitish = "main"
        $LocalGitDir = Join-Path $WorkspaceRoot ".git"
        if (Test-Path -LiteralPath $LocalGitDir) {
            $gitCmd = Get-Command git -ErrorAction SilentlyContinue
            if ($gitCmd) {
                $prevEap = $ErrorActionPreference
                $ErrorActionPreference = "Continue"
                $detectedBranch = (& $gitCmd.Source -C $WorkspaceRoot rev-parse --abbrev-ref HEAD 2>$null | Out-String).Trim()
                $ErrorActionPreference = $prevEap
                if (-not [string]::IsNullOrWhiteSpace($detectedBranch) -and $detectedBranch -ne "HEAD") {
                    $TargetCommitish = $detectedBranch
                }
            }
        }

        # 1. Check if release tag already exists
        $GetTagUrl = "https://api.github.com/repos/$EffectiveRepo/releases/tags/$TagName"
        $TagResp = Invoke-GitHubApiCurl -Method "GET" -Url $GetTagUrl -Token $GitHubTokenInMem

        $ReleaseObj = $null
        if ($TagResp.HttpCode -eq 200 -and (-not [string]::IsNullOrWhiteSpace($TagResp.Body))) {
            $ExistingRel = $TagResp.Body | ConvertFrom-Json
            Write-Host "  -> 기존 릴리스($TagName, ID=$($ExistingRel.id))가 존재하여 제목/노트를 갱신합니다..." -ForegroundColor Yellow
            $PatchPayload = (@{
                name       = $ReleaseTitle
                body       = $Notes
                draft      = $false
                prerelease = $false
            } | ConvertTo-Json -Depth 4)
            $PatchUrl = "https://api.github.com/repos/$EffectiveRepo/releases/$($ExistingRel.id)"
            $PatchResp = Invoke-GitHubApiCurl -Method "PATCH" -Url $PatchUrl -Token $GitHubTokenInMem -JsonBody $PatchPayload
            if ($PatchResp.HttpCode -lt 200 -or $PatchResp.HttpCode -ge 300) {
                Write-Host "[실패] 기존 GitHub Release 메타데이터 수정 실패 (HTTP $($PatchResp.HttpCode))." -ForegroundColor Red
                exit 1
            }
            $ReleaseObj = $PatchResp.Body | ConvertFrom-Json
        } elseif ($TagResp.HttpCode -eq 404) {
            Write-Host "  -> 신규 GitHub Release($TagName)를 생성합니다..." -ForegroundColor Cyan
            $CreatePayload = (@{
                tag_name         = $TagName
                target_commitish = $TargetCommitish
                name             = $ReleaseTitle
                body             = $Notes
                draft            = $false
                prerelease       = $false
            } | ConvertTo-Json -Depth 4)
            $CreateUrl = "https://api.github.com/repos/$EffectiveRepo/releases"
            $CreateResp = Invoke-GitHubApiCurl -Method "POST" -Url $CreateUrl -Token $GitHubTokenInMem -JsonBody $CreatePayload
            if ($CreateResp.HttpCode -lt 200 -or $CreateResp.HttpCode -ge 300) {
                Write-Host "[실패] GitHub Release 생성 실패 (HTTP $($CreateResp.HttpCode)). 저장소($EffectiveRepo)에 최소 1개의 커밋이 푸시되어 있는지 확인해 주세요." -ForegroundColor Red
                if ($CreateResp.Body) {
                    Write-Host $CreateResp.Body -ForegroundColor DarkYellow
                }
                exit 1
            }
            $ReleaseObj = $CreateResp.Body | ConvertFrom-Json
        } else {
            Write-Host "[실패] GitHub Release 조회 실패 (HTTP $($TagResp.HttpCode))." -ForegroundColor Red
            exit 1
        }

        $ReleaseId = $ReleaseObj.id
        $ExistingAssets = @()
        if ($ReleaseObj.assets) {
            $ExistingAssets = @($ReleaseObj.assets)
        }

        $MacDmgName = "Radiant Presenter_${Version}_universal.dmg"
        $MacDmgPath = Join-Path $InstallerDir $MacDmgName
        $MacAppTarName = "Radiant Presenter_${Version}_universal.app.tar.gz"
        $MacAppTarPath = Join-Path $InstallerDir $MacAppTarName

        $AssetsToUpload = @(
            [pscustomobject]@{
                LocalPath = $SetupDestPath
                AssetName = "Radiant.Presenter_${Version}_x64-setup.exe"
                AltNames  = @("Radiant.Presenter_${Version}_x64-setup.exe", "Radiant Presenter_${Version}_x64-setup.exe")
                MimeType  = "application/octet-stream"
            },
            [pscustomobject]@{
                LocalPath = $PortableDestPath
                AssetName = "Radiant.Presenter.exe"
                AltNames  = @("Radiant.Presenter.exe", "Radiant Presenter.exe")
                MimeType  = "application/octet-stream"
            },
            [pscustomobject]@{
                LocalPath = $ZipDestPath
                AssetName = "Radiant.Presenter_${Version}_x64-setup.zip"
                AltNames  = @("Radiant.Presenter_${Version}_x64-setup.zip", "Radiant Presenter_${Version}_x64-setup.zip")
                MimeType  = "application/zip"
            },
            [pscustomobject]@{
                LocalPath = $LatestJsonPath
                AssetName = "latest.json"
                AltNames  = @("latest.json")
                MimeType  = "application/json"
            }
        )
        if (Test-Path -LiteralPath $MacDmgPath) {
            $AssetsToUpload += [pscustomobject]@{
                LocalPath = $MacDmgPath
                AssetName = "Radiant.Presenter_${Version}_universal.dmg"
                AltNames  = @("Radiant.Presenter_${Version}_universal.dmg", $MacDmgName)
                MimeType  = "application/octet-stream"
            }
        }
        if (Test-Path -LiteralPath $MacAppTarPath) {
            $AssetsToUpload += [pscustomobject]@{
                LocalPath = $MacAppTarPath
                AssetName = "Radiant.Presenter_${Version}_universal.app.tar.gz"
                AltNames  = @("Radiant.Presenter_${Version}_universal.app.tar.gz", $MacAppTarName)
                MimeType  = "application/gzip"
            }
        }

        foreach ($item in $AssetsToUpload) {
            # Delete matching existing asset(s) if clobbering an existing release
            foreach ($oldAsset in $ExistingAssets) {
                if ($oldAsset.name -in $item.AltNames) {
                    Write-Host ("  -> 기존 첨부 파일 교체 삭제 중: {0}" -f $oldAsset.name) -ForegroundColor Gray
                    $DelUrl = "https://api.github.com/repos/$EffectiveRepo/releases/assets/$($oldAsset.id)"
                    $DelResp = Invoke-GitHubApiCurl -Method "DELETE" -Url $DelUrl -Token $GitHubTokenInMem
                    if ($DelResp.HttpCode -ne 204 -and $DelResp.HttpCode -ne 404) {
                        Write-Host "[실패] 기존 릴리스 첨부 파일 삭제 실패 ($($oldAsset.name), HTTP $($DelResp.HttpCode))." -ForegroundColor Red
                        exit 1
                    }
                }
            }

            $EncodedName = [uri]::EscapeDataString($item.AssetName)
            $UploadUrl = "https://uploads.github.com/repos/$EffectiveRepo/releases/$ReleaseId/assets?name=$EncodedName"
            $SizeMb = ((Get-Item -LiteralPath $item.LocalPath).Length / 1MB)
            Write-Host ("  -> 파일 업로드 중: {0} ({1:N1} MB)..." -f $item.AssetName, $SizeMb) -ForegroundColor Yellow

            $UpResp = Invoke-GitHubApiCurl `
                -Method "POST" `
                -Url $UploadUrl `
                -Token $GitHubTokenInMem `
                -BinaryFilePath $item.LocalPath `
                -ContentType $item.MimeType

            if ($UpResp.HttpCode -lt 200 -or $UpResp.HttpCode -ge 300) {
                Write-Host "[실패] 릴리스 파일 업로드 실패 ($($item.AssetName), HTTP $($UpResp.HttpCode))." -ForegroundColor Red
                if ($UpResp.Body) {
                    Write-Host $UpResp.Body -ForegroundColor DarkYellow
                }
                exit 1
            }
            Write-Host ("     [완료] {0}" -f $item.AssetName) -ForegroundColor Green
        }

        Write-Host "`n==============================================================" -ForegroundColor Cyan
        Write-Host " [배포 완료] GitHub Releases v$Version 원클릭 업로드 성공!" -ForegroundColor Green
        Write-Host " 릴리스 페이지 : https://github.com/$EffectiveRepo/releases/tag/$TagName" -ForegroundColor Green
        Write-Host " 최신 다운로드 : https://github.com/$EffectiveRepo/releases/latest" -ForegroundColor Green
        Write-Host " 이제 모든 교회 PC의 Radiant Presenter [업데이트] 탭에서 1클릭 업데이트가 가능합니다!" -ForegroundColor Cyan
        Write-Host "==============================================================" -ForegroundColor Cyan
    } finally {
        $GitHubTokenInMem = $null
    }
} else {
    $RepoExample = if ($EffectiveRepo) { $EffectiveRepo } else { "dohyunlim/radiant-presenter" }
    Write-Host "`n==============================================================" -ForegroundColor Yellow
    Write-Host " [빌드 완료 — GitHub Releases 업로드 안내]" -ForegroundColor Yellow
    Write-Host "==============================================================" -ForegroundColor Yellow
    Write-Host " 최신 v$Version 실행 파일과 설치 프로그램 빌드가 완료되었습니다!" -ForegroundColor Green
    Write-Host ""
    Write-Host " [방법 A] 웹 브라우저에서 30초 만에 업로드하기 (프로그램 설치 불필요):" -ForegroundColor Cyan
    Write-Host "   1. https://github.com/$RepoExample/releases/new 접속" -ForegroundColor White
    Write-Host "   2. Choose a tag 에 'v$Version' 입력 (Create new tag 선택)" -ForegroundColor White
    Write-Host "   3. Release title 에 'Radiant Presenter v$Version' 입력 후 패치 내용 작성" -ForegroundColor White
    Write-Host "   4. 아래 빌드된 파일을 마우스로 끌어다 놓고 [Publish release] 클릭:" -ForegroundColor White
    Write-Host "      - $SetupDestPath" -ForegroundColor Green
    Write-Host "      - $PortableDestPath" -ForegroundColor Green
    Write-Host "      - $ZipDestPath" -ForegroundColor Green
    Write-Host "      - $LatestJsonPath" -ForegroundColor Green
    Write-Host ""
    Write-Host " [방법 B] Git 자격 증명 연동 후 명령어 한 줄로 자동 업로드하기:" -ForegroundColor Cyan
    Write-Host "   .\system\publish-release.ps1 -Version $Version -Repo `"$RepoExample`" -Notes `"$Notes`"" -ForegroundColor White
    Write-Host "==============================================================" -ForegroundColor Yellow
}
