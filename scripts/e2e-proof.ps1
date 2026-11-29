<#
.SYNOPSIS
    Orchestrateur de preuve E2E - version durcie.
.PARAMETER Phase
    all | doctor | list | scan | reporter | env-up | migrate | e2e |
    validate | proof | env-down
#>
[CmdletBinding()]
param(
    [ValidateSet('all','doctor','list','scan','reporter','env-up','migrate','e2e','validate','proof','env-down')]
    [string]$Phase = 'all',
    [switch]$SkipTeardown,
    [switch]$FailFast,
    [string]$ArtifactDir = 'artifacts/e2e-proof'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference    = 'SilentlyContinue'

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $repoRoot

$reportFile   = Join-Path $ArtifactDir 'e2e-report.json'
$manifestFile = Join-Path $ArtifactDir 'manifest.json'
$stateFile    = Join-Path $ArtifactDir '.state.json'
$logFile      = Join-Path $ArtifactDir 'run.log'

New-Item -ItemType Directory -Force -Path $ArtifactDir | Out-Null

# ---------------------- helpers ----------------------
$script:phaseStatus = [ordered]@{}

function Write-Phase([string]$n, [string]$msg) {
    $l = "[{0}] {1} - {2}" -f (Get-Date -Format 'HH:mm:ss'), $n, $msg
    Write-Host $l -ForegroundColor Cyan
    Add-ContentSafe $l
}
function Write-Ok([string]$m)   { Write-Host "  [OK] $m" -ForegroundColor Green;  Add-ContentSafe "  OK: $m"   }
function Write-Warn2([string]$m){ Write-Host "  [!] $m" -ForegroundColor Yellow; Add-ContentSafe "  WARN: $m" }
function Write-Err2([string]$m) { Write-Host "  [X] $m" -ForegroundColor Red;    Add-ContentSafe "  ERR: $m"  }

function Start-Phase([string]$name) {
    $script:phaseStatus[$name] = 'running'
    Write-Host ""
    Write-Host ">>> PHASE $name" -ForegroundColor Magenta
    Write-Phase $name 'debut'
}
function Complete-Phase([string]$name) {
    $script:phaseStatus[$name] = 'ok'
    Write-Phase $name 'ok'
}
function Skip-Phase([string]$name, [string]$why) {
    $script:phaseStatus[$name] = "skipped ($why)"
    Write-Warn2 "$name ignoree : $why"
}
function Fail-Phase([string]$name, [string]$why) {
    $script:phaseStatus[$name] = "failed ($why)"
    Write-Err2 "$name echouee : $why"
}

# Lance un executable et echoue immediatement si le code de sortie est != 0.
function Invoke-Exe {
    param(
        [Parameter(Mandatory, Position=0)][string]$Exe,
        [Parameter(ValueFromRemainingArguments)][string[]]$CmdArgs
    )
    Write-Verbose "  > $Exe $($CmdArgs -join ' ')"
    & $Exe @CmdArgs
    $code = $LASTEXITCODE
    if ($null -eq $code -or $code -ne 0) {
        throw "$Exe a echoue (exit=$code)"
    }
}

function Assert-Cmd([string]$c, [string]$h) {
    if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { throw "Commande '$c' introuvable. $h" }
}

function Save-State([hashtable]$s) {
    $s | ConvertTo-Json -Depth 5 | Set-Content $stateFile -Encoding utf8
}
function Load-State {
    if (Test-Path $stateFile) { return Get-Content $stateFile -Raw | ConvertFrom-Json }
    return $null
}

# ---------------------- phases ----------------------
function Invoke-PhasePreflight {
    Assert-Cmd 'node' 'Installez Node 20+'
    Assert-Cmd 'npm' 'Installez npm'
    Assert-Cmd 'docker' 'Docker Desktop requis'
    Assert-Cmd 'git' 'Git requis'

    docker info *> $null
    if ($LASTEXITCODE -ne 0) { throw 'Docker daemon non demarre.' }

    if ($env:E2E_BASE_URL -and $env:E2E_BASE_URL -match 'prod') {
        throw "E2E_BASE_URL pointe vers la production : $($env:E2E_BASE_URL). Refus."
    }
    if ($env:STRIPE_SECRET_KEY -and $env:STRIPE_SECRET_KEY -notmatch '^sk_test_') {
        throw 'STRIPE_SECRET_KEY doit etre une cle de test (sk_test_...).'
    }
    if ($env:DATABASE_URL -and $env:DATABASE_URL -notmatch 'e2e|test|localhost|127\.0\.0\.1') {
        throw 'DATABASE_URL ne pointe pas vers une base isolee.'
    }

    $commit  = (git rev-parse HEAD).Trim()
    $branch  = (git rev-parse --abbrev-ref HEAD).Trim()
    $dirty   = [bool](git status --porcelain)

    Write-Ok "node $(node -v) / npm $(npm -v)"
    Write-Ok "commit $($commit.Substring(0,8)) ($branch)$(if($dirty){' [dirty]'}else{''})"

    Save-State @{
        commit    = $commit
        branch    = $branch
        dirty     = $dirty
        startedAt = (Get-Date).ToString('o')
    }
}

function Invoke-PhaseScan {
    $patterns = @(
        @{ n='Stripe sk';     r='sk_(live|test)_[A-Za-z0-9]{20,}' }
        @{ n='Stripe pk';     r='pk_(live|test)_[A-Za-z0-9]{20,}' }
        @{ n='JWT';           r='eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.' }
        @{ n='AWS access';    r='AKIA[0-9A-Z]{16}' }
        @{ n='Private key';   r='-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----' }
    )
    $scanDirs = @('e2e','src/__tests__','tests','reporters','scripts')
    $files = foreach ($d in $scanDirs) {
        if (Test-Path $d) {
            Get-ChildItem -Path $d -Recurse -File -Include *.ts,*.js,*.ps1,*.yml,*.yaml -ErrorAction SilentlyContinue
        }
    }
    $failures = @()
    foreach ($p in $patterns) {
        foreach ($f in $files) {
            $m = Select-String -Path $f.FullName -Pattern $p.r -AllMatches -ErrorAction SilentlyContinue
            if ($m) { $failures += "$($p.n) dans $($f.FullName):$($m[0].LineNumber)" }
        }
    }
    foreach ($f in $files) {
        $h = Select-String -Path $f.FullName -Pattern '(console\.(log|info)|logger\.(info|debug)).*(https?://[^\s]*invit|invitationUrl\s*[:=]|inviteUrl\s*[:=]|[?&]token=|[?&]code=.*invit)' -ErrorAction SilentlyContinue
        if ($h) { $failures += "log d'invitation dans $($f.FullName):$($h[0].LineNumber)" }
    }
    if (@($failures).Count -gt 0) {
        $failures | ForEach-Object { Write-Err2 $_ }
        throw "$(@($failures).Count) probleme(s) detecte(s)."
    }
    Write-Ok 'Aucun identifiant en dur, aucun log d''invitation.'
}

function Invoke-PhaseReporter {
    $testPath = 'reporters/redacted-json.test.ts'
    if (-not (Test-Path $testPath)) { throw "Test du reporter introuvable : $testPath" }
    Invoke-Exe 'npx' 'vitest' 'run' $testPath
    Write-Ok 'Reporter valide (expurgation prouvee).'
}

function Invoke-PhaseEnvUp {
    $compose = 'docker-compose.e2e.yml'
    if (-not (Test-Path $compose)) { throw "$compose introuvable." }
    Invoke-Exe 'docker' 'compose' '-f' $compose 'up' '-d' '--wait'

    $deadline = (Get-Date).AddSeconds(60)
    do {
        docker compose -f $compose exec -T postgres pg_isready -U postgres *> $null
        if ($LASTEXITCODE -eq 0) { Write-Ok 'Postgres pret.'; return }
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $deadline)
    throw 'Postgres non pret apres 60 s.'
}

function Invoke-PhaseMigrate {
    $env:DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/memolib_e2e'
    Invoke-Exe 'npx' 'prisma' 'migrate' 'deploy'
    Write-Ok 'Migrations appliquees.'
}

function Invoke-PhaseE2E {
    $env:E2E_BASE_URL   = 'http://localhost:3000'
    $env:E2E_DB         = 'postgres-testcontainer'
    $env:E2E_BLOB       = 'local-mock'
    $env:E2E_STRIPE     = 'test-mode'
    $env:E2E_CLERK      = 'test-instance'
    $env:E2E_AI         = 'mock'
    $env:E2E_EMAIL      = 'mailpit'

    & npx playwright test --config=playwright.config.smoke.ts
    $code = $LASTEXITCODE

    if (-not (Test-Path $reportFile)) { throw "Rapport E2E absent : $reportFile" }
    if ($code -ne 0) {
        if ($FailFast) { throw "Playwright exit=$code (rapport partiel ecrit)." }
        Write-Warn2 "Playwright exit=$code - rapport partiel conserve."
    } else {
        Write-Ok 'Tous les scenarios E2E passent.'
    }
}

function Invoke-PhaseValidate {
    if (-not (Test-Path $reportFile)) { throw "Rapport absent : $reportFile" }
    $raw  = Get-Content $reportFile -Raw
    $json = $raw | ConvertFrom-Json

    $leaks = @()
    if ($raw -match 'sk_(live|test)_[A-Za-z0-9]{20,}')               { $leaks += 'Stripe secret' }
    if ($raw -match '\beyJ[A-Za-z0-9_-]{20,}\.')                      { $leaks += 'JWT' }
    if ($raw -match 'https?://[^\s"]+/invit[^\s"]*/[^\s"]+')          { $leaks += 'URL d''invitation' }
    if ($raw -match '[\w.+-]+@(?!example\.test)[\w-]+\.[\w.-]+')      { $leaks += 'Email reel' }
    if ($raw -match '\b(?:user|org|cus|pi|evt|sub)_[A-Za-z0-9]{6,}\b'){ $leaks += 'ID Clerk/Stripe brut' }

    if (@($leaks).Count -gt 0) {
        $leaks | ForEach-Object { Write-Err2 "Fuite : $_" }
        throw 'Rapport non conforme.'
    }
    if (-not $json.PSObject.Properties['redactions'] -or @($json.redactions).Count -lt 5) {
        throw 'Champ "redactions" manquant ou incomplet.'
    }
    if (-not $json.PSObject.Properties['services'] -or @($json.services.PSObject.Properties).Count -lt 3) {
        throw 'Champ "services" manquant ou incomplet.'
    }
    Write-Ok "Rapport expurge : $($json.summary.passed)/$($json.summary.total) passes."
    Write-Ok "Services : $($json.services.PSObject.Properties.Name -join ', ')"
}

function Invoke-PhaseProof {
    $state  = Load-State
    $report = Get-Content $reportFile -Raw | ConvertFrom-Json
    $hash   = (Get-FileHash $reportFile -Algorithm SHA256).Hash.ToLower()

    $manifest = [ordered]@{
        schemaVersion = 1
        generatedAt   = (Get-Date).ToString('o')
        commit        = if ($state) { $state.commit } else { $null }
        branch        = if ($state) { $state.branch } else { $null }
        dirty         = if ($state) { $state.dirty  } else { $null }
        environment   = 'isolated-e2e'
        services      = $report.services
        summary       = $report.summary
        artifacts     = @(
            @{ path = 'e2e-report.json'; sha256 = $hash; role = 'rapport-expurge' }
        )
        verification  = @{
            command  = 'Get-FileHash artifacts/e2e-proof/e2e-report.json -Algorithm SHA256'
            expected = $hash
        }
        limits = @(
            'La preuve atteste le parcours execute dans cet environnement isole a cette date.',
            'Elle ne constitue pas une garantie de conformite ni de securite en production.',
            'Les services externes (Clerk, Stripe, IA, email) etaient simules.'
        )
    }
    $manifest | ConvertTo-Json -Depth 6 | Set-Content $manifestFile -Encoding utf8
    Write-Ok "Manifest : $manifestFile"
    Write-Ok "Hash : $hash"
    if ($report.summary.failed -gt 0) {
        Write-Warn2 "Preuve produite avec $($report.summary.failed) scenario(s) en echec."
    }
}

function Invoke-PhaseEnvDown {
    if ($SkipTeardown) { Write-Warn2 'Teardown ignore (-SkipTeardown).'; return }
    $compose = 'docker-compose.e2e.yml'
    if (Test-Path $compose) {
        & cmd /c "docker compose -f $compose down -v --remove-orphans >nul 2>nul"
        $exit = $LASTEXITCODE
        if ($exit -ne 0) { Write-Warn2 "docker compose down exit=$exit (non bloquant)" }
    }
    Write-Ok 'Teardown termine (best-effort)'
}
    Write-Ok 'Conteneurs, volumes et base supprimes.'

# ---------------------- doctor ----------------------
function Invoke-PhaseDoctor {
    Write-Host "`n=== Diagnostic (aucune action) ===`n" -ForegroundColor Magenta
    $checks = @(
        @{ n='Node >= 20';        ok = { (node -v) -match '^v(2[0-9]|[3-9][0-9])' } }
        @{ n='npm';              ok = { [bool](Get-Command npm -ErrorAction SilentlyContinue) } }
        @{ n='Docker daemon';    ok = { docker info *> $null; $LASTEXITCODE -eq 0 } }
        @{ n='Compose v2';       ok = { docker compose version *> $null; $LASTEXITCODE -eq 0 } }
        @{ n='git';              ok = { [bool](Get-Command git -ErrorAction SilentlyContinue) } }
        @{ n='package.json';     ok = { Test-Path 'package.json' } }
        @{ n='package-lock.json';ok = { Test-Path 'package-lock.json' } }
        @{ n='prisma/schema';    ok = { Test-Path 'prisma/schema.prisma' } }
        @{ n='Dockerfile.frontend'; ok = { Test-Path 'Dockerfile.frontend' } }
        @{ n='docker-compose.e2e.yml'; ok = { Test-Path 'docker-compose.e2e.yml' } }
        @{ n='playwright.config'; ok = { Test-Path 'playwright.config.ts' } }
        @{ n='reporters/redacted-json.ts'; ok = { Test-Path 'reporters/redacted-json.ts' } }
        @{ n='reporters/redacted-json.test.ts'; ok = { Test-Path 'reporters/redacted-json.test.ts' } }
        @{ n='dossier e2e/';     ok = { Test-Path 'e2e' } }
        @{ n='e2e/global-setup'; ok = { Test-Path 'e2e/global-setup.ts' } }
        @{ n='e2e/global-teardown'; ok = { Test-Path 'e2e/global-teardown.ts' } }
        @{ n='STRIPE_SECRET_KEY (test)'; ok = { -not $env:STRIPE_SECRET_KEY -or $env:STRIPE_SECRET_KEY -match '^sk_test_' } }
        @{ n='DATABASE_URL isolee'; ok = { -not $env:DATABASE_URL -or $env:DATABASE_URL -match 'e2e|test|localhost|127\.0\.0\.1' } }
    )
    foreach ($c in $checks) {
        try {
            $result = & $c.ok
            if ($result) { Write-Host ("  [OK] {0}" -f $c.n) -ForegroundColor Green }
            else         { Write-Host ("  [X] {0}  ? MANQUANT" -f $c.n) -ForegroundColor Red }
        } catch {
            Write-Host ("  [X] {0}  ? erreur: {1}" -f $c.n, $_.Exception.Message) -ForegroundColor Red
        }
    }
    Write-Host "`nFin du diagnostic.`n" -ForegroundColor Magenta
}

function Invoke-PhaseList {
    Write-Host "Phases disponibles :`n  doctor, list, scan, reporter, env-up, migrate, e2e, validate, proof, env-down, all" -ForegroundColor Cyan
}

# ---------------------- orchestrateur ----------------------
$phaseMap = @{
    'scan'     = { Invoke-PhasePreflight; Invoke-PhaseScan }
    'reporter' = { Invoke-PhasePreflight; Invoke-PhaseReporter }
    'env-up'   = { Invoke-PhasePreflight; Invoke-PhaseEnvUp; Invoke-PhaseMigrate }
    'migrate'  = { Invoke-PhasePreflight; Invoke-PhaseEnvUp; Invoke-PhaseMigrate }
    'e2e'      = { Invoke-PhasePreflight; Invoke-PhaseScan; Invoke-PhaseReporter; Invoke-PhaseEnvUp; Invoke-PhaseMigrate; Invoke-PhaseE2E }
    'validate' = { Invoke-PhaseValidate }
    'proof'    = { Invoke-PhaseValidate; Invoke-PhaseProof }
    'env-down' = { Invoke-PhaseEnvDown }
    'all'      = {
        Invoke-PhasePreflight
        Invoke-PhaseScan
        Invoke-PhaseReporter
        Invoke-PhaseEnvUp
        Invoke-PhaseMigrate
        Invoke-PhaseE2E
        Invoke-PhaseValidate
        Invoke-PhaseProof
        Invoke-PhaseEnvDown
    }
}

$phaseFuncs = @{
    'preflight' = { Invoke-PhasePreflight }
    'scan'      = { Invoke-PhaseScan }
    'reporter'  = { Invoke-PhaseReporter }
    'env-up'    = { Invoke-PhaseEnvUp }
    'migrate'   = { Invoke-PhaseMigrate }
    'e2e'       = { Invoke-PhaseE2E }
    'validate'  = { Invoke-PhaseValidate }
    'proof'     = { Invoke-PhaseProof }
    'env-down'  = { Invoke-PhaseEnvDown }
}

Write-Host "`n=== MemoLib - Preuve E2E ($Phase) ===`n" -ForegroundColor Magenta

$exitCode = 0
try {
    switch ($Phase) {
        'doctor'   { Invoke-PhaseDoctor }
        'list'     { Invoke-PhaseList }
        'all'      {
            foreach ($name in @('preflight','scan','reporter','env-up','migrate','e2e','validate','proof','env-down')) {
                Start-Phase $name
                & $phaseFuncs[$name]
                Complete-Phase $name
            }
        }
        'e2e'      {
            foreach ($name in @('preflight','scan','reporter','env-up','migrate','e2e')) {
                Start-Phase $name
                & $phaseFuncs[$name]
                Complete-Phase $name
            }
            if (-not $SkipTeardown) {
                Start-Phase 'env-down'
                & $phaseFuncs['env-down']
                Complete-Phase 'env-down'
            }
        }
        'env-up'   {
            foreach ($name in @('preflight','env-up','migrate')) {
                Start-Phase $name
                & $phaseFuncs[$name]
                Complete-Phase $name
            }
        }
        'migrate'  {
            foreach ($name in @('preflight','env-up','migrate')) {
                Start-Phase $name
                & $phaseFuncs[$name]
                Complete-Phase $name
            }
        }
        default    {
            Start-Phase $Phase
            & $phaseFuncs[$Phase]
            Complete-Phase $Phase
        }
    }
} catch {
    $current = $script:phaseStatus.Keys | Where-Object { $script:phaseStatus[$_] -eq 'running' } | Select-Object -Last 1
    if ($current) { Fail-Phase $current $_.Exception.Message }
    Write-Host "`nErreur : $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Stack :`n$($_.ScriptStackTrace)" -ForegroundColor DarkGray
    $exitCode = 1
} finally {
    # Nettoyage de securite si on est en echec et que l'env tourne encore
    if ($exitCode -ne 0 -and -not $SkipTeardown -and (Test-Path 'docker-compose.e2e.yml')) {
        Write-Warn2 'Teardown de securite apres echec?'
        docker compose -f docker-compose.e2e.yml down -v --remove-orphans *> $null
    }

    Write-Host "`n=== Resume ===" -ForegroundColor Magenta
    if ($script:phaseStatus.Count -eq 0) {
        Write-Host "  Aucune phase executee." -ForegroundColor Yellow
    } else {
        foreach ($k in $script:phaseStatus.Keys) {
            $v = $script:phaseStatus[$k]
            $c = switch -Wildcard ($v) {
                'ok'      { 'Green' }
                'skipped*'{ 'Yellow' }
                'failed*' { 'Red' }
                default   { 'Gray' }
            }
            Write-Host ("  {0,-12} {1}" -f $k, $v) -ForegroundColor $c
        }
    }
    if (Test-Path $logFile) { Write-Host "`nLog : $logFile" -ForegroundColor DarkGray }
}

exit $exitCode
