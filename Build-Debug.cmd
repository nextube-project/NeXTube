@echo off
setlocal
cd /d "%~dp0"
call npm ci || goto fail
call npm test || goto fail
call npm run android:sync || goto fail
cd android || goto fail
call gradlew.bat :app:assembleDebug || goto fail
echo Built %CD%\app\build\outputs\apk\debug\app-debug.apk
pause
exit /b 0
:fail
echo Build stopped. See the error above and BUILD.md.
pause
exit /b 1
