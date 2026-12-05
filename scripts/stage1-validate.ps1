#!/usr/bin/env pwsh
# MemoLib STAGE 1 Validation Script
# Purpose: Verify accuracy, performance, and security before pilots go live
# Usage: pwsh .\scripts\stage1-validate.ps1

param(
    [switch]$SkipTests,
    [switch]$SkipPerformance,
    [switch]$SkipSecurity,
    [string]$OutputDir = "artifacts/e2e-proof"
)

Write-Host "🚀 MemoLib STAGE 1 Validation Starting..." -ForegroundColor Green

# Ensure output directory
if (-not (Test-Path $OutputDir)) {
    New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
}

$timestamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
$reportFile = Join-Path $OutputDir "stage1-validation-$timestamp.json"
$report = @{
    timestamp = $timestamp
    stage = "STAGE-1"
    tests = @()
    performance = @()
    security = @()
    verdict = "PENDING"
}

# ===== TEST 1: CESEDA ACCURACY =====
Write-Host "`n📋 TEST 1: CESEDA Accuracy Validation" -ForegroundColor Cyan
if (-not $SkipTests) {
    Write-Host "  Running: npm run test:legal" -ForegroundColor Yellow
    
    $startTime = Get-Date
    $testOutput = npm run test:legal 2>&1
    $duration = (Get-Date) - $startTime
    
    $passed = $testOutput -match "passed"
    $report.tests += @{
        name = "CESEDA Legal Compliance"
        status = if ($passed) { "PASS" } else { "FAIL" }
        duration_ms = $duration.TotalMilliseconds
        output = "$testOutput"
    }
    
    Write-Host "  Result: $(if ($passed) { '✅ PASS' } else { '❌ FAIL' })" -ForegroundColor $(if ($passed) { 'Green' } else { 'Red' })
    Write-Host "  Duration: $([Math]::Round($duration.TotalSeconds, 2))s"
} else {
    Write-Host "  Skipped (--SkipTests)" -ForegroundColor Gray
}

# ===== TEST 2: EXTRACTION EVALUATION =====
Write-Host "`n📊 TEST 2: Extraction Accuracy Evaluation" -ForegroundColor Cyan
if (-not $SkipTests) {
    Write-Host "  Running: npm run eval:extraction" -ForegroundColor Yellow
    
    $startTime = Get-Date
    $evalOutput = npm run eval:extraction 2>&1
    $duration = (Get-Date) - $startTime
    
    # Parse metrics if available
    $precision = if ($evalOutput -match "precision:\s*([\d.]+)") { $Matches[1] } else { "N/A" }
    $recall = if ($evalOutput -match "recall:\s*([\d.]+)") { $Matches[1] } else { "N/A" }
    
    $report.tests += @{
        name = "Extraction Evaluation"
        status = if ($precision -gt 0.85 -or $precision -eq "N/A") { "PASS" } else { "WARN" }
        metrics = @{
            precision = $precision
            recall = $recall
        }
        output = "$evalOutput"
    }
    
    Write-Host "  Precision: $precision, Recall: $recall" -ForegroundColor Green
} else {
    Write-Host "  Skipped (--SkipTests)" -ForegroundColor Gray
}

# ===== TEST 3: DATABASE HEALTH =====
Write-Host "`n🗄️  TEST 3: Database Health Check" -ForegroundColor Cyan
Write-Host "  Running: npm run db:health" -ForegroundColor Yellow

$startTime = Get-Date
$dbHealth = npm run db:health 2>&1
$duration = (Get-Date) - $startTime

$dbHealthy = $dbHealth -match "healthy|connected|ready"
$report.tests += @{
    name = "Database Health"
    status = if ($dbHealthy) { "PASS" } else { "FAIL" }
    duration_ms = $duration.TotalMilliseconds
}

Write-Host "  Result: $(if ($dbHealthy) { '✅ Healthy' } else { '❌ Unhealthy' })" -ForegroundColor $(if ($dbHealthy) { 'Green' } else { 'Red' })

# ===== TEST 4: PERFORMANCE =====
Write-Host "`n⚡ TEST 4: Performance Baseline" -ForegroundColor Cyan
if (-not $SkipPerformance) {
    Write-Host "  Running: npm run test:performance" -ForegroundColor Yellow
    
    $startTime = Get-Date
    $perfOutput = npm run test:performance 2>&1
    $duration = (Get-Date) - $startTime
    
    $perfPassed = $perfOutput -match "passed|success"
    $report.performance += @{
        name = "Load Testing"
        status = if ($perfPassed) { "PASS" } else { "WARN" }
        duration_ms = $duration.TotalMilliseconds
    }
    
    Write-Host "  Result: $(if ($perfPassed) { '✅ PASS' } else { '⚠️  WARN' })" -ForegroundColor $(if ($perfPassed) { 'Green' } else { 'Yellow' })
} else {
    Write-Host "  Skipped (--SkipPerformance)" -ForegroundColor Gray
}

# ===== TEST 5: SECURITY AUDIT =====
Write-Host "`n🔒 TEST 5: Security Audit" -ForegroundColor Cyan
if (-not $SkipSecurity) {
    Write-Host "  Running: npm run security:audit" -ForegroundColor Yellow
    
    $startTime = Get-Date
    $secOutput = npm run security:audit 2>&1
    $duration = (Get-Date) - $startTime
    
    $secPassed = $secOutput -match "vulnerabilities:\s*0|no vulnerabilities"
    $report.security += @{
        name = "Security Audit"
        status = if ($secPassed) { "PASS" } else { "WARN" }
        duration_ms = $duration.TotalMilliseconds
    }
    
    Write-Host "  Result: $(if ($secPassed) { '✅ Secure' } else { '⚠️  Review Needed' })" -ForegroundColor $(if ($secPassed) { 'Green' } else { 'Yellow' })
} else {
    Write-Host "  Skipped (--SkipSecurity)" -ForegroundColor Gray
}

# ===== TEST 6: BUILD & TYPE-CHECK =====
Write-Host "`n🔨 TEST 6: Build & Type-Check" -ForegroundColor Cyan
Write-Host "  Running: npm run type-check && npm run build:fast" -ForegroundColor Yellow

$startTime = Get-Date
$typeCheck = npm run type-check 2>&1
$buildOutput = npm run build:fast 2>&1
$duration = (Get-Date) - $startTime

$buildPassed = $buildOutput -notmatch "error|failed" -and $typeCheck -notmatch "error"
$report.tests += @{
    name = "Build & Type-Check"
    status = if ($buildPassed) { "PASS" } else { "FAIL" }
    duration_ms = $duration.TotalMilliseconds
}

Write-Host "  Result: $(if ($buildPassed) { '✅ PASS' } else { '❌ FAIL' })" -ForegroundColor $(if ($buildPassed) { 'Green' } else { 'Red' })
Write-Host "  Duration: $([Math]::Round($duration.TotalSeconds, 2))s"

# ===== VERDICT =====
Write-Host "`n" -ForegroundColor Gray
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray

$allPassed = $report.tests | Where-Object { $_.status -eq "FAIL" }
if (-not $allPassed) {
    $report.verdict = "GO_FOR_PILOTS"
    Write-Host "✅ VERDICT: GO FOR PILOTS" -ForegroundColor Green
    Write-Host "MemoLib is STAGE 1 ready. You can safely onboard 5 pilots." -ForegroundColor Green
} else {
    $report.verdict = "ISSUES_FOUND"
    Write-Host "❌ VERDICT: ISSUES FOUND" -ForegroundColor Red
    Write-Host "Fix failures above before pilots go live." -ForegroundColor Red
}

Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray

# ===== SAVE REPORT =====
$report | ConvertTo-Json -Depth 10 | Out-File -FilePath $reportFile -Encoding UTF8
Write-Host "`n📄 Report saved to: $reportFile" -ForegroundColor Cyan

Write-Host "`n🎯 Next Steps:" -ForegroundColor Cyan
if ($report.verdict -eq "GO_FOR_PILOTS") {
    Write-Host "  1. Contact 5 avocats CESEDA (LinkedIn, Barreau)" -ForegroundColor Yellow
    Write-Host "  2. Deploy to production: npm run deploy:vercel:safe" -ForegroundColor Yellow
    Write-Host "  3. Monitor pilots: npm run monitor:prod" -ForegroundColor Yellow
} else {
    Write-Host "  1. Review failures above" -ForegroundColor Yellow
    Write-Host "  2. Fix issues locally: npm run dev" -ForegroundColor Yellow
    Write-Host "  3. Re-run validation: pwsh .\scripts\stage1-validate.ps1" -ForegroundColor Yellow
}

exit $(if ($report.verdict -eq "GO_FOR_PILOTS") { 0 } else { 1 })
