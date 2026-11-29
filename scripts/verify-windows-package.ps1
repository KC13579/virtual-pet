param(
  [string]$SetupDirectory = "src-tauri/target/release/bundle/nsis",
  [string]$ReportPath = "artifacts/windows-package-verification.json"
)
$ErrorActionPreference = "Stop"
function Normalize-InstalledPath([string]$Path) {
  $normalized = [IO.Path]::GetFullPath($Path)
  if ($normalized.StartsWith('\\?\UNC\')) {
    $normalized = '\\' + $normalized.Substring(8)
  } elseif ($normalized.StartsWith('\\?\')) {
    $normalized = $normalized.Substring(4)
  }
  return $normalized.TrimEnd('\')
}
$setup = Get-ChildItem $SetupDirectory -Filter "*-setup.exe" -Recurse | Select-Object -First 1
if (-not $setup) { throw "Windows NSIS installer not found." }
$installDirectory = Join-Path $env:RUNNER_TEMP "Pangpang-install-check"
$installer = Start-Process -FilePath $setup.FullName -ArgumentList @("/S", "/D=$installDirectory") -Wait -PassThru
if ($installer.ExitCode -ne 0) { throw "Installer failed: $($installer.ExitCode)" }
$app = Get-ChildItem $installDirectory -Filter "*.exe" -File |
  Where-Object { $_.Name -notmatch "uninstall" } | Select-Object -First 1
if (-not $app) { throw "Installed application executable is missing." }
$pe = [IO.File]::ReadAllBytes($app.FullName)
$peOffset = [BitConverter]::ToInt32($pe, 0x3c)
if ([BitConverter]::ToUInt16($pe, $peOffset + 4) -ne 0x8664) { throw "Expected a Windows x64 application." }
$skinDirectory = [IO.Path]::GetFullPath((Join-Path $installDirectory "skins/pangpang"))
$skin = Get-Content (Join-Path $skinDirectory "skin.json") -Raw -Encoding utf8 | ConvertFrom-Json
$defaults = Get-Content (Join-Path $installDirectory "skins/defaults.json") -Raw -Encoding utf8 | ConvertFrom-Json
$actionCount = @($skin.actions.PSObject.Properties).Count
$frameCount = @(Get-ChildItem (Join-Path $skinDirectory "actions") -Filter "*.png" -Recurse).Count
if ($actionCount -ne 48 -or $frameCount -ne 192) { throw "Incomplete Pangpang animation resources." }
if (@($skin.forms).Count -ne 2 -or @($skin.interactions).Count -ne 6 -or @($skin.snacks).Count -ne 3) {
  throw "Pangpang forms, interactions or snacks are incomplete."
}
if ($defaults.preferenceKey -ne "pangpang" -or $skin.actions.idle.fps -ne 0.5) {
  throw "Bundled defaults or calm idle settings are incorrect."
}
$firstLaunch = $false
$process = $null
$diagnosticsDirectory = [IO.Path]::GetFullPath("artifacts/windows-diagnostics")
New-Item $diagnosticsDirectory -ItemType Directory -Force | Out-Null
$stdoutLog = Join-Path $diagnosticsDirectory "stdout.log"
$stderrLog = Join-Path $diagnosticsDirectory "stderr.log"
$env:DAIDAI_DEBUG = "1"
try {
  $process = Start-Process -FilePath $app.FullName -WorkingDirectory $installDirectory -PassThru -RedirectStandardOutput $stdoutLog -RedirectStandardError $stderrLog
  $dataPath = Join-Path $env:APPDATA "daidai-pet/data.json"
  Write-Host "Installed application: $($app.FullName)"
  Write-Host "Expected Pangpang directory: $skinDirectory"
  Write-Host "Expected data file: $dataPath"
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    $process.Refresh()
    if ($process.HasExited) { throw "Application exited during first launch: $($process.ExitCode)" }
    if (Test-Path $dataPath) {
      $data = Get-Content $dataPath -Raw -Encoding utf8 | ConvertFrom-Json
      if ((Normalize-InstalledPath $data.settings.skin) -eq (Normalize-InstalledPath $skinDirectory) -and $data.settings.name -eq $defaults.name) {
        $firstLaunch = $true
        break
      }
    }
  }
  if (-not $firstLaunch) {
    Write-Host "Main window: $($process.MainWindowHandle), title: $($process.MainWindowTitle)"
    if (Test-Path $dataPath) {
      $observed = Get-Content $dataPath -Raw -Encoding utf8 | ConvertFrom-Json
      Write-Host "Observed settings: $($observed.settings | ConvertTo-Json -Compress)"
    } else {
      Write-Host "Application data file was not created."
    }
    throw "First launch did not initialize the bundled Pangpang skin within 30 seconds."
  }
}
finally {
  if ($process -and -not $process.HasExited) { Stop-Process -Id $process.Id -Force }
  if (Test-Path $stdoutLog) { Get-Content $stdoutLog | Write-Output }
  if (Test-Path $stderrLog) { Get-Content $stderrLog | Write-Output }
}
$report = [ordered]@{
  platform = "Windows x64"
  installer = $setup.Name
  sha256 = (Get-FileHash $setup.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  silentInstallation = "passed"
  actionGroups = $actionCount
  pngFrames = $frameCount
  forms = @($skin.forms).Count
  interactions = @($skin.interactions).Count
  extraSnacks = @($skin.snacks).Count
  firstLaunchDefaultSkin = "pangpang"
  firstLaunch = "passed"
}
New-Item (Split-Path $ReportPath) -ItemType Directory -Force | Out-Null
$report | ConvertTo-Json | Set-Content $ReportPath -Encoding utf8
$report | ConvertTo-Json | Write-Output
