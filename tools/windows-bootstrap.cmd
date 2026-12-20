@echo off
setlocal
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" if exist ".venv\setup-ready" goto launch
echo Installing Python 3.12 for @ARCH@. First setup requires internet access.
curl.exe -fsSL --retry 2 "https://github.com/astral-sh/uv/releases/download/0.14.0/uv-@ARCH@-pc-windows-msvc.zip" -o "applypilot-uv.zip" || goto failed
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $zip=[IO.File]::ReadAllBytes('applypilot-uv.zip'); $hash=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($zip)).Replace('-',''); if ($hash -ne '@DIGEST@') { throw 'Unexpected uv download hash' }; [Reflection.Assembly]::LoadWithPartialName('System.IO.Compression.FileSystem') | Out-Null; $archive=[IO.Compression.ZipFile]::OpenRead('applypilot-uv.zip'); [IO.Directory]::CreateDirectory('.applypilot-tools') | Out-Null; [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry('uv.exe'),'.applypilot-tools\uv.exe',$true); $archive.Dispose()" || goto failed
".applypilot-tools\uv.exe" --no-config venv --seed --managed-python --python cpython-3.12.16-windows-@ARCH@-none .venv || goto failed
echo ready>".venv\setup-ready"
:launch
if /i "%~1"=="--setup-only" (
  ".venv\Scripts\python.exe" start.py --setup-only || goto failed
  exit /b 0
)
".venv\Scripts\python.exe" start.py || goto failed
exit /b 0
:failed
echo Setup or launch failed. Check your connection, folder permissions and README.md.
if /i not "%~1"=="--setup-only" pause
exit /b 1
