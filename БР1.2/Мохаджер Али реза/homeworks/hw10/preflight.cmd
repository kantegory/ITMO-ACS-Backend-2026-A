@echo off
setlocal
set "NO_PROXY=127.0.0.1,localhost"
set "K6_NO_USAGE_REPORT=true"
k6 run --no-usage-report "%~dp0tests\preflight.js"
exit /b %errorlevel%
