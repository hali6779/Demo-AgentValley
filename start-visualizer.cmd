@echo off
:: Agent-Chronicles-Visualizer — Windows Launcher
:: Run from PowerShell: .\start-visualizer.cmd

title Agent-Chronicles-Visualizer

echo.
echo  ^+----------------------------------------------------------^+
echo  ^|   Agent-Chronicles-Visualizer  (RPG Edition)            ^|
echo  ^+----------------------------------------------------------^+
echo.

:: Check Node.js
where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js not found. Please install from https://nodejs.org
    pause
    exit /b 1
)
for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Node.js %NODE_VER%

set "SCRIPT_DIR=%~dp0"
set "BACKEND_DIR=%SCRIPT_DIR%backend"
set "FRONTEND_DIR=%SCRIPT_DIR%frontend"

:: Install backend deps if needed
if not exist "%BACKEND_DIR%\node_modules" (
    echo.
    echo [INFO] Installing backend dependencies...
    cd /d "%BACKEND_DIR%"
    call npm install --registry https://registry.npmjs.org --silent
    echo [OK] Backend deps installed
) else (
    echo [OK] Backend deps ready
)

:: Install frontend deps if needed
if not exist "%FRONTEND_DIR%\node_modules" (
    echo.
    echo [INFO] Installing frontend dependencies...
    cd /d "%FRONTEND_DIR%"
    call npm install --registry https://registry.npmjs.org --silent
    echo [OK] Frontend deps installed
) else (
    echo [OK] Frontend deps ready
)

:: Start backend in new window
echo.
echo [INFO] Starting backend watcher...
start "Agent-Chronicles Backend" /min cmd /c "cd /d "%BACKEND_DIR%" && node server.js"

:: Wait a moment
timeout /t 2 /nobreak >nul

:: Start frontend in new window
echo [INFO] Starting frontend...
start "Agent-Chronicles Frontend" cmd /c "cd /d "%FRONTEND_DIR%" && npx vite --port 5173 --open"

:: Wait for frontend to boot
timeout /t 4 /nobreak >nul

:: Open browser
echo [INFO] Opening browser...
start "" "http://localhost:5173"

echo.
echo  +==========================================================+
echo  ^|  Visualizer live at: http://localhost:5173               ^|
echo  ^|  WebSocket backend:  ws://localhost:8765                 ^|
echo  ^|  Close the backend/frontend windows to stop             ^|
echo  +==========================================================+
echo.
pause
