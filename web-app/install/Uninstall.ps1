# ถอนการติดตั้ง DMX Hall Console
$AppName = 'DMX Hall Console'
Add-Type -AssemblyName System.Windows.Forms
$r = [System.Windows.Forms.MessageBox]::Show("ถอนการติดตั้ง $AppName ?`n(Cue ที่บันทึกในเบราว์เซอร์จะยังอยู่)", $AppName, 'YesNo', 'Question')
if ($r -ne 'Yes') { exit }
$Dest = Join-Path $env:LOCALAPPDATA "Programs\$AppName"
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path ([Environment]::GetFolderPath('Desktop')) "$AppName.lnk")
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path ([Environment]::GetFolderPath('Programs')) $AppName)
Set-Location $env:TEMP
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $Dest
[System.Windows.Forms.MessageBox]::Show("ถอนการติดตั้ง $AppName แล้ว", $AppName) | Out-Null
