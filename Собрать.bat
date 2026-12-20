@echo off
rem Builds MGRS-Converter.exe (Rust + Tauri). Build files go to %LOCALAPPDATA%\mgrs-converter-build, outside OneDrive.
cd /d "%~dp0src-tauri"
set CARGO_TARGET_DIR=%LOCALAPPDATA%\mgrs-converter-build
cargo build --release || (pause & exit /b 1)
copy /y "%CARGO_TARGET_DIR%\release\mgrs-converter.exe" "%~dp0MGRS-Converter.exe" >nul
echo.
echo Done: %~dp0MGRS-Converter.exe
pause
