# ติดตั้ง DMX Hall Console (เฉพาะผู้ใช้นี้ ไม่ต้องใช้สิทธิ์ผู้ดูแลระบบ)
$ErrorActionPreference = 'Stop'
$AppName = 'DMX Hall Console'
$Src     = Split-Path -Parent $MyInvocation.MyCommand.Path
$Dest    = Join-Path $env:LOCALAPPDATA "Programs\$AppName"

# หาเบราว์เซอร์ที่รองรับ Web Serial + จอย (Edge หรือ Chrome)
$Browser = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $Browser) { throw 'ไม่พบ Microsoft Edge หรือ Google Chrome ในเครื่องนี้' }

# คัดลอกไฟล์แอป
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
foreach ($f in 'index.html','icon.ico','icon.png','Uninstall.ps1','Uninstall.bat') {
  Copy-Item -Force (Join-Path $Src $f) (Join-Path $Dest $f)
}

# สร้างทางลัด
$Url  = ([System.Uri](Join-Path $Dest 'index.html')).AbsoluteUri
$AppArgs = "--app=`"$Url`" --window-size=1600,900"
$Shell = New-Object -ComObject WScript.Shell
function New-AppShortcut($Path, $Target, $Arguments, $Desc) {
  $s = $Shell.CreateShortcut($Path)
  $s.TargetPath = $Target; $s.Arguments = $Arguments
  $s.IconLocation = (Join-Path $Dest 'icon.ico'); $s.Description = $Desc
  $s.WorkingDirectory = $Dest
  $s.Save()
}
$StartDir = Join-Path ([Environment]::GetFolderPath('Programs')) $AppName
New-Item -ItemType Directory -Force -Path $StartDir | Out-Null
New-AppShortcut (Join-Path $StartDir "$AppName.lnk") $Browser $AppArgs 'คอนโซลคุมไฟ DMX ห้องจัดเลี้ยง'
New-AppShortcut (Join-Path $StartDir "Uninstall $AppName.lnk") (Join-Path $Dest 'Uninstall.bat') '' "ถอนการติดตั้ง $AppName"
New-AppShortcut (Join-Path ([Environment]::GetFolderPath('Desktop')) "$AppName.lnk") $Browser $AppArgs 'คอนโซลคุมไฟ DMX ห้องจัดเลี้ยง'

Write-Host "ติดตั้งเสร็จ: $Dest"
Write-Host "ทางลัด: เดสก์ท็อป และเมนู Start > $AppName"
