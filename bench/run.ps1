# Spike page for Voice Live: http://localhost:9012
$wt = "$HOME\wd\projects\precursor\.claude\worktrees\jarvis-voice-architecture-3abb42"
$env:PYTHONPATH = "$wt;$wt\spikes\voice-live"
Set-Location "$wt\spikes\voice-live"
& "$HOME\wd\projects\precursor\.venv\Scripts\python.exe" -m uvicorn relay:app --port 9012
