@echo off
cd /d "%~dp0"
if not exist node_modules call npm ci --no-audit --no-fund
if not exist dist\ctrl\index.html call npm run build
start "" http://localhost:4300
node serve-local.js
