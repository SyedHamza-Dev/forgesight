# Resource usage

The project must run on a 16 GB laptop next to an editor and a browser (`docs/requirements.md`).
Measure again at the end of each milestone that adds a running part.

## M1 (2026-12-26)

Machine: Windows 11, i5-1245U, 16 GB RAM. Development mode, as described in the README:
Postgres in Docker, `uvicorn --reload`, `next dev`. Measured after a few minutes of use (sign-in,
users and audit pages), idle at the time of reading. Values are Windows working sets (Task
Manager "memory") and `docker stats`; one reading, not an average.

| Part | Memory |
|---|---|
| Postgres container (`docker stats`, limit 512 MB) | 63 MB |
| WSL virtual machine that runs Docker (`vmmemWSL`, includes Postgres) | 314 MB |
| Docker Desktop processes | about 270 MB |
| Backend: `uv` plus `uvicorn --reload` (reloader and worker) | 64 MB |
| Web: `next dev` with Turbopack (3 Node processes) | 458 MB |
| **Total for the project** | **about 1.1 GB** |

Not included: the browser tab and the editor. The whole machine had 2.8 GB free at the time,
with other applications open.

## How to measure

```powershell
docker stats --no-stream --format "{{.Name}} {{.MemUsage}}"
Get-Process vmmemWSL, "Docker Desktop", com.docker.backend | Select-Object ProcessName, @{n="MB";e={[int]($_.WorkingSet64/1MB)}}
```

For the backend and web servers, add up the working sets of the process tree that serves port
8000 and port 3000 (`Get-NetTCPConnection -LocalPort 3000` gives the process id).

## Notes

- `next dev` is the largest part. A production build (`npm run build`, `npm start`) uses less,
  but it is not the daily workflow.
- Later milestones add the worker (M2), the model (M3), and an optional local LLM through Ollama
  (M5). The LLM will be the largest by far, which is why it stays optional (Compose profile).
