# Sets SwingLab up on this computer: the video converter it needs for iPhone clips, and a desktop icon that starts it.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

$converter = Join-Path $here 'converter\ffmpeg.exe'
if (-not (Test-Path $converter)) {
  # Other apps in the folder next to this one already came with a copy.
  $copy = Get-ChildItem (Join-Path $here '..\*\.venv\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg*.exe') | Select-Object -First 1
  if (-not $copy) { throw 'Could not find a copy of ffmpeg, the video converter.' }
  New-Item -ItemType Directory -Force (Split-Path -Parent $converter) | Out-Null
  Copy-Item $copy.FullName $converter
}

$pyw = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python314\pythonw.exe'
if (-not (Test-Path $pyw)) {
  $pyw = (Get-Command pythonw.exe -All -ErrorAction SilentlyContinue | Where-Object { $_.Source -notlike '*WindowsApps*' } | Select-Object -First 1).Source
}
if (-not $pyw) { throw 'Could not find pythonw.exe (Python for Windows).' }
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'SwingLab.lnk'))
$lnk.TargetPath = $pyw
$lnk.Arguments = '"' + (Join-Path $here 'SwingLab.pyw') + '"'
$lnk.WorkingDirectory = $here
$lnk.IconLocation = (Join-Path $here 'swinglab.ico')
$lnk.Description = 'Golf swing breakdowns (saved on this computer)'
$lnk.Save()
Write-Output "Made $($lnk.FullName)"
