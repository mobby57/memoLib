# Audit Senior MemoLib - Exécution Nov 28, 2026
# Phases: Sécurité, SEO, Qualité, Performance

Set-Location "C:\Users\moros\Desktop\PROD\memolib-production"

Write-Host "`n=== AUDIT MEMOLIB - $(Get-Date -Format 'dd/MM/yyyy HH:mm:ss') ===" -ForegroundColor Cyan

# Phase 1: Sécurité
Write-Host "`n[PHASE 1] Sécurité & Légal" -ForegroundColor Green
if (Test-Path ".env.local") {
    Write-Host "✅ .env.local présent"
} else {
    Write-Host "❌ .env.local manquant" -ForegroundColor Red
}

if (Test-Path "public/sitemap.xml") {
    Write-Host "✅ Sitemap.xml présent"
} else {
    Write-Host "⚠️ Sitemap.xml manquant" -ForegroundColor Yellow
}

# Phase 2: SEO
Write-Host "`n[PHASE 2] SEO & Partage" -ForegroundColor Green
if (Test-Path "public/robots.txt") {
    Write-Host "✅ Robots.txt présent"
} else {
    Write-Host "⚠️ Robots.txt manquant" -ForegroundColor Yellow
}

# Phase 3: Qualité
Write-Host "`n[PHASE 3] Qualité & Conversion" -ForegroundColor Green
$formCount = (Get-ChildItem -Path "src/components/forms" -Recurse -Include "*.tsx" -ErrorAction SilentlyContinue | Measure-Object).Count
Write-Host "✅ Formulaires détectés: $formCount"

if (Test-Path "src/lib/rate-limit.ts") {
    Write-Host "✅ Rate Limit module présent"
} else {
    Write-Host "⚠️ Rate Limit module manquant" -ForegroundColor Yellow
}

# Phase 4: RGPD Violations
Write-Host "`n[PHASE 4] RGPD & Logs" -ForegroundColor Green
$rgpdFiles = Get-ChildItem -Path "src" -Recurse -Include "*.ts", "*.tsx" -ErrorAction SilentlyContinue
$violations = 0
foreach ($file in $rgpdFiles) {
    $content = Get-Content $file -ErrorAction SilentlyContinue
    if ($content -match "console\.(log|error|warn).*email" -or $content -match "console\.(log|error|warn).*userId") {
        $violations++
    }
}
if ($violations -eq 0) {
    Write-Host "✅ Aucune violation RGPD détectée (logs propres)"
} else {
    Write-Host "🚨 $violations violations RGPD potentielles" -ForegroundColor Magenta
}

Write-Host "`n=== Audit terminé ===" -ForegroundColor Cyan
