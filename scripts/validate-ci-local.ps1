param(
    [switch]$RunHostBuild
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Invoke-Check {
    param(
        [string]$Name,
        [scriptblock]$Command
    )

    Write-Host "`n=== $Name ==="
    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "$Name a echoue (code $LASTEXITCODE)."
    }
}

Push-Location $root
try {
    Invoke-Check 'Lint' { npm run lint }
    Invoke-Check 'Type-check' { npm run type-check }
    Invoke-Check 'Tests extraction' { npm run test:extraction-eval }
    Invoke-Check 'Tests CI' { npm run test:ci }

    $buildSkipped = $true
    if ($RunHostBuild) {
        $publicChanges = @(git status --porcelain -- 'public')
        if ($LASTEXITCODE -ne 0) {
            throw 'Impossible de verifier les modifications de public.'
        }
        if ($publicChanges.Count -gt 0) {
            Write-Warning 'Build local ignore : des modifications existent dans public. Preserve-les avant de continuer.'
        } else {
            Invoke-Check 'Build Next.js local' { npm run build }
            $buildSkipped = $false
        }
    } else {
        Write-Warning 'Build local ignore : il execute prebuild et peut modifier des fichiers SEO. Utilisez -RunHostBuild apres verification.'
    }

    $imageTag = 'memolib-ci-validation:' + [guid]::NewGuid().ToString('N')
    Invoke-Check 'Build Docker' {
        docker build --file 'docker\Dockerfile.frontend' --target runner --tag $imageTag .
    }
    Write-Host "Image locale creee : $imageTag"

    if ($buildSkipped) {
        Write-Warning 'Validation partielle : le build Next.js local n''a pas ete execute.'
        exit 1
    }
    Write-Host 'Verifications locales terminees. Aucun push ni migration execute.'
} finally {
    Pop-Location
}
