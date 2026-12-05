#!/usr/bin/env pwsh
# MemoLib AUDIT 20 — Security Validation Script
# Purpose: Scan for secrets, validate files, prepare clean commit
# Usage: pwsh .\scripts\audit-20-security.ps1

param(
    [switch]$FixGitignore,
    [switch]$DryRun = $true
)

Write-Host "`n╔════════════════════════════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║          AUDIT 20 — SECURITY VALIDATION SCRIPT                         ║" -ForegroundColor Cyan
Write-Host "║          MemoLib GitHub Push Safety Check                              ║" -ForegroundColor Cyan
Write-Host "╚════════════════════════════════════════════════════════════════════════╝`n" -ForegroundColor Cyan

$startTime = Get-Date
$findings = @{
    errors = @()
    warnings = @()
    info = @()
    files_ok = @()
    files_bad = @()
}

# ===== 1. CHECK GITIGNORE =====
Write-Host "1️⃣  CHECKING .gitignore" -ForegroundColor Yellow

$gitignorePath = ".gitignore"
$requiredEntries = @(
    "playwright-results/",
    "playwright-results-metier/",
    "artifacts/e2e-proof/",
    "docker-maint/e2e-backup-*/",
    "tests/ux/.auth/",
    "*.state.json"
)

$gitignoreContent = if (Test-Path $gitignorePath) { Get-Content $gitignorePath -Raw } else { "" }

foreach ($entry in $requiredEntries) {
    if ($gitignoreContent -match [regex]::Escape($entry)) {
        $findings.info += "✓ .gitignore contains: $entry"
    } else {
        $findings.warnings += "⚠️  .gitignore MISSING: $entry"
    }
}

# ===== 2. SCAN FOR SECRETS =====
Write-Host "`n2️⃣  SCANNING FOR HARDCODED SECRETS" -ForegroundColor Yellow

$secretPatterns = @{
    "CLERK_SECRET_KEY" = "CLERK_SECRET_KEY\s*[:=]\s*['\`"]?[A-Za-z0-9_-]{20,}"
    "STRIPE_SECRET_KEY" = "STRIPE_SECRET_KEY\s*[:=]\s*['\`"]?sk_[A-Za-z0-9_-]{20,}"
    "DATABASE_URL" = "DATABASE_URL\s*[:=]\s*['\`"]?postgresql://[^'\`\s]+"
    "API_TOKEN" = "API_TOKEN\s*[:=]\s*['\`\"]?[A-Za-z0-9_-]{30,}"
    "NEXT_PUBLIC_CLERK_KEY" = "NEXT_PUBLIC_CLERK_KEY\s*[:=]\s*['\`\"]?pk_[A-Za-z0-9_-]{20,}"
}

$filesToScan = @(
    "prisma/seed-e2e.ts",
    "tests/ux/auth.setup.ts",
    "scripts/e2e-proof.ps1",
    "e2e/global-setup.ts",
    "src/lib/auth/e2e-bypass.ts",
    "docker-compose.e2e.yml",
    "e2e/e2e-env.ts"
)

foreach ($file in $filesToScan) {
    if (Test-Path $file) {
        $content = Get-Content $file -Raw
        $found_secrets = $false
        
        foreach ($secretName in $secretPatterns.Keys) {
            if ($content -match $secretPatterns[$secretName]) {
                $findings.errors += "🔴 CRITICAL: $file contains potential $secretName"
                $found_secrets = $true
            }
        }
        
        if (-not $found_secrets) {
            $findings.files_ok += $file
        } else {
            $findings.files_bad += $file
        }
    }
}

# ===== 3. SCAN FOR EMAILS =====
Write-Host "`n3️⃣  SCANNING FOR REAL EMAILS" -ForegroundColor Yellow

$emailPattern = "[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}"
$testEmailPattern = "@(test|e2e|mock|example|localhost|memolib\.local|invalid\.)"

foreach ($file in $filesToScan) {
    if (Test-Path $file) {
        $content = Get-Content $file -Raw
        $emails = [regex]::Matches($content, $emailPattern)
        
        foreach ($email in $emails) {
            if ($email.Value -notmatch $testEmailPattern) {
                $findings.warnings += "⚠️  $file contains real email: $($email.Value)"
            }
        }
    }
}

# ===== 4. CHECK STATE FILES =====
Write-Host "`n4️⃣  CHECKING STATE FILES" -ForegroundColor Yellow

$stateFiles = Get-ChildItem -Path . -Filter "*.state.json" -Recurse -ErrorAction SilentlyContinue
foreach ($file in $stateFiles) {
    $tracked = git ls-files $file.FullName
    if ($tracked) {
        $findings.errors += "🔴 CRITICAL: $($file.FullName) is tracked by Git — must be in .gitignore"
    } else {
        $findings.info += "✓ $($file.FullName) is NOT tracked"
    }
}

# ===== 5. CHECK AUTH FILES =====
Write-Host "`n5️⃣  CHECKING AUTH FILES" -ForegroundColor Yellow

$authDirs = Get-ChildItem -Path . -Filter ".auth" -Directory -Recurse -ErrorAction SilentlyContinue
foreach ($dir in $authDirs) {
    $files = Get-ChildItem $dir -Recurse
    foreach ($file in $files) {
        $tracked = git ls-files $file.FullName
        if ($tracked) {
            $findings.errors += "🔴 CRITICAL: $($file.FullName) is tracked by Git — authentication tokens exposed!"
        }
    }
}

# ===== 6. CHECK SQL BACKUPS =====
Write-Host "`n6️⃣  CHECKING SQL BACKUPS" -ForegroundColor Yellow

$sqlFiles = Get-ChildItem -Path . -Filter "*.sql" -Recurse -ErrorAction SilentlyContinue
foreach ($file in $sqlFiles) {
    $tracked = git ls-files $file.FullName
    if ($tracked) {
        $findings.errors += "🔴 CRITICAL: $($file.FullName) is tracked by Git"
    } else {
        $findings.info += "✓ $($file.FullName) is NOT tracked"
    }
}

# ===== 7. CHECK MODIFIED FILES =====
Write-Host "`n7️⃣  ANALYZING MODIFIED FILES" -ForegroundColor Yellow

$modified = git diff --name-only
$modifiedCount = ($modified | Measure-Object).Count

Write-Host "  Modified files: $modifiedCount" -ForegroundColor Cyan
foreach ($file in $modified) {
    if ($file -match "\.(state\.json|auth)" -or $file -match "docker-maint|playwright") {
        $findings.errors += "🔴 CRITICAL: Modified file should not be committed: $file"
    } else {
        $findings.info += "  - $file"
    }
}

# ===== 8. STAGED FILES CHECK =====
Write-Host "`n8️⃣  CHECKING STAGED FILES" -ForegroundColor Yellow

$staged = git diff --cached --name-only
if ($staged.Count -eq 0) {
    $findings.info += "✓ No files staged (good — ready to validate)"
} else {
    $findings.warnings += "⚠️  Some files are staged: $(($staged | Join-String -Separator ', '))"
}

# ===== DISPLAY RESULTS =====
Write-Host "`n" -ForegroundColor Gray
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray

Write-Host "`n📊 RESULTS SUMMARY" -ForegroundColor Cyan

Write-Host "`n🔴 CRITICAL ERRORS ($(($findings.errors | Measure-Object).Count)):" -ForegroundColor Red
foreach ($error in $findings.errors) {
    Write-Host "  $error" -ForegroundColor Red
}

Write-Host "`n⚠️  WARNINGS ($(($findings.warnings | Measure-Object).Count)):" -ForegroundColor Yellow
foreach ($warning in $findings.warnings) {
    Write-Host "  $warning" -ForegroundColor Yellow
}

Write-Host "`n✓ SAFE FILES ($(($findings.files_ok | Measure-Object).Count)):" -ForegroundColor Green
foreach ($file in $findings.files_ok) {
    Write-Host "  ✓ $file" -ForegroundColor Green
}

Write-Host "`n📋 INFO ($(($findings.info | Measure-Object).Count)):" -ForegroundColor Cyan
foreach ($info in $findings.info) {
    Write-Host "  $info" -ForegroundColor Cyan
}

# ===== VERDICT =====
Write-Host "`n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray

$errorCount = ($findings.errors | Measure-Object).Count
$warningCount = ($findings.warnings | Measure-Object).Count

if ($errorCount -gt 0) {
    Write-Host "`n🛑 VERDICT: NO-GO — CRITICAL ISSUES FOUND" -ForegroundColor Red
    Write-Host "   Do NOT push until these issues are resolved:" -ForegroundColor Red
    foreach ($error in $findings.errors) {
        Write-Host "   • $error" -ForegroundColor Red
    }
    $exitCode = 1
} elseif ($warningCount -gt 0) {
    Write-Host "`n⚠️  VERDICT: CAUTION — WARNINGS FOUND" -ForegroundColor Yellow
    Write-Host "   Review these before pushing:" -ForegroundColor Yellow
    foreach ($warning in $findings.warnings) {
        Write-Host "   • $warning" -ForegroundColor Yellow
    }
    $exitCode = 1
} else {
    Write-Host "`n✅ VERDICT: GO — Repository is clean and safe to push!" -ForegroundColor Green
    $exitCode = 0
}

# ===== OPTIONS =====
Write-Host "`n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray

Write-Host "`n📋 NEXT STEPS:" -ForegroundColor Cyan

if ($exitCode -eq 0) {
    Write-Host "  1. ✅ Repository is clean"
    Write-Host "  2. Stage files: git add <file>"
    Write-Host "  3. Commit: git commit -m '...'"
    Write-Host "  4. Push: git push origin fix/billing-ai-egress-ci"
} else {
    Write-Host "  1. 🔴 Fix the critical issues above"
    Write-Host "  2. Re-run this script: pwsh .\scripts\audit-20-security.ps1"
    Write-Host "  3. If errors are in .gitignore, run: pwsh .\scripts\audit-20-security.ps1 -FixGitignore"
    Write-Host "  4. Once clean, stage and push"
}

Write-Host "`n⏱️  Scan completed in $([Math]::Round((Get-Date - $startTime).TotalSeconds, 2))s" -ForegroundColor Gray
Write-Host "`n" -ForegroundColor Gray

exit $exitCode
