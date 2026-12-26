param([switch]$EmbedGemini = $true, [switch]$Install, [switch]$NoGemini)
if ($NoGemini) { $EmbedGemini = $false }
$ErrorActionPreference = 'Stop'
Push-Location "$PSScriptRoot\android"
try {
    $folder = '.personal-signing'
    if (!(Test-Path $folder)) { New-Item -ItemType Directory $folder | Out-Null }
    $passfile = "$folder\password.dpapi"
    $keystore = "$folder\lifeos.p12"
    if ((Test-Path $passfile) -and !(Test-Path $keystore)) { throw 'Recover the original signing keystore before building.' }
    if (!(Test-Path $passfile)) {
        if (Test-Path $keystore) { throw 'Recover the original signing credentials before building.' }
        $bytes = New-Object byte[] 32
        [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $passfile
    }
    $secure = Get-Content $passfile | ConvertTo-SecureString
    $env:LIFEOS_SIGN_PASSWORD = [Net.NetworkCredential]::new('', $secure).Password
    if (!(Test-Path $keystore)) {
        & keytool.exe -genkeypair -keystore $keystore -storetype PKCS12 -alias personal -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=LifeOS Personal" -storepass:env LIFEOS_SIGN_PASSWORD
        if ($LASTEXITCODE) { throw 'Signing key creation failed.' }
    }
    $options = @()
    if ($EmbedGemini) {
        Write-Warning 'Private APK includes your Gemini key. Use -NoGemini before sharing.'
        $env:LIFEOS_BUNDLED_KEY = & node --env-file=../.env -e "process.stdout.write(process.env.GEMINI_API_KEY || '')"
        if ($LASTEXITCODE -or $env:LIFEOS_BUNDLED_KEY -notmatch '^[\x21-\x7E]{24,256}$') { throw 'Check GEMINI_API_KEY in .env.' }
        $options += '-PlifeosShared'
    }
    & .\gradlew.bat :app:assembleRelease @options --offline --no-daemon --console=plain
    if ($LASTEXITCODE) { throw 'Assembly failed.' }
    $apk = (Resolve-Path -LiteralPath 'app\build\outputs\apk\release\app-release.apk').Path
    Write-Host "APK: $apk"
    if ($Install) {
        $adb = if ($env:ANDROID_HOME) { "$env:ANDROID_HOME\platform-tools\adb.exe" } else { 'adb.exe' }
        & $adb -d install --no-streaming -r $apk
        if ($LASTEXITCODE) { throw 'USB update failed. Check the ADB error above.' }
    }
} finally {
    if ($EmbedGemini) { $env:LIFEOS_BUNDLED_KEY = $null }
    $env:LIFEOS_SIGN_PASSWORD = $null
    Pop-Location
}
