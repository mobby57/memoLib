param(
    [switch]$Apply
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$workflowPath = Join-Path $root '.github\workflows\ci-cd.yml'
$configPath = Join-Path $root 'next.config.js'

$status = @(git -C $root status --porcelain -- '.github\workflows\ci-cd.yml' 'next.config.js')
if ($LASTEXITCODE -ne 0) {
    throw 'Impossible de verifier l''etat Git.'
}
if ($status.Count -gt 0) {
    throw 'Les fichiers cibles ont des modifications existantes. Examinez-les avant de continuer.'
}

$workflow = [System.IO.File]::ReadAllText($workflowPath)
$config = [System.IO.File]::ReadAllText($configPath)
$oldTest = 'run: npm run test:ci || echo "JEST_EXIT_CODE=1" >> $GITHUB_ENV'
$newTest = 'run: npm run test:ci'
$oldNeeds = 'needs: [build-and-test, security-scan]'
$newNeeds = 'needs: [build-and-test, docker-build, security-scan]'
$configAnchor = 'const nextConfig = {'
$configAddition = "const nextConfig = {`n  ...(process.env.DOCKER_BUILD === '1' ? { output: 'standalone' } : {}),"
$verifyStart = '      - name: Verify tests passed'
$buildStart = '      - name: Build Next.js'

foreach ($check in @(
    @{ Text = $workflow; Value = $oldTest; Name = 'commande de tests' },
    @{ Text = $workflow; Value = $oldNeeds; Name = 'dependances du Quality Gate' },
    @{ Text = $workflow; Value = $verifyStart; Name = 'etape de couverture' },
    @{ Text = $workflow; Value = $buildStart; Name = 'etape de build' },
    @{ Text = $config; Value = $configAnchor; Name = 'configuration Next.js' }
)) {
    $first = $check.Text.IndexOf($check.Value, [System.StringComparison]::Ordinal)
    if ($first -lt 0 -or $check.Text.IndexOf($check.Value, $first + $check.Value.Length, [System.StringComparison]::Ordinal) -ge 0) {
        throw "Le repere '$($check.Name)' est absent ou ambigu. Aucun fichier modifie."
    }
}
if ($config.Contains("output: 'standalone'")) {
    throw 'Le mode standalone est deja configure. Aucun fichier modifie.'
}

$start = $workflow.IndexOf($verifyStart, [System.StringComparison]::Ordinal)
$end = $workflow.IndexOf($buildStart, [System.StringComparison]::Ordinal)
if ($end -le $start) {
    throw 'Ordre inattendu des etapes CI. Aucun fichier modifie.'
}
$updatedWorkflow = $workflow.Remove($start, $end - $start).Replace($oldTest, $newTest).Replace($oldNeeds, $newNeeds)
if ($config.Contains("`r`n")) {
    $configAddition = $configAddition.Replace("`n", "`r`n")
}
$updatedConfig = $config.Replace($configAnchor, $configAddition)

if (-not $Apply) {
    Write-Output 'Verification OK. Utilisez -Apply pour modifier le workflow et la configuration Next.js.'
    exit 0
}

foreach ($change in @(
    @{ Path = $workflowPath; Content = $updatedWorkflow },
    @{ Path = $configPath; Content = $updatedConfig }
)) {
    $bytes = [System.IO.File]::ReadAllBytes($change.Path)
    $hasBom = $bytes.Length -ge 3 -and $bytes[0] -eq 239 -and $bytes[1] -eq 187 -and $bytes[2] -eq 191
    [System.IO.File]::WriteAllText($change.Path, $change.Content, [System.Text.UTF8Encoding]::new($hasBom))
}

Write-Output 'Corrections appliquees. Aucun test, push ou migration n''a ete lance.'
Write-Output 'Verifiez les tests en echec, le type-check, le build et l''image Docker avant de pousser.'
