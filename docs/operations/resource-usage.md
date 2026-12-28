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

## M2 (2026-12-26)

Same machine and development mode, now with the worker and a replay at `--speed 60` running, the
machine page open (refreshing every 10 s), and about 50,000 readings stored. One reading.
Windows trims working sets when memory is short (2.0 GB was free), so private bytes are given
too; they are closer to what a process holds.

| Part | Working set | Private |
|---|---|---|
| Postgres container (`docker stats`, limit 512 MB) | 199 MB | |
| WSL virtual machine (`vmmemWSL`, includes Postgres) | 709 MB | |
| Docker Desktop processes | about 260 MB | |
| Backend: `uvicorn --reload` (reloader and server) | 98 MB | 99 MB |
| Worker (`python -m app.worker`) | 58 MB | 62 MB |
| Replayer (`python -m app.replayer`) | 48 MB | 51 MB |
| Web: `next dev` (3 Node processes) | 89 MB (trimmed) | 627 MB |
| **Total for the project** | **about 1.3 GB** | **about 1.8 GB counting `next dev` private** |

Compared with M1: the worker and the replayer are small (about 110 MB together). Postgres grew
from 63 MB to 199 MB as it caches the readings table, and the WSL machine with it. `next dev`
remains the largest part.

## M3 (2026-12-28)

Same machine and development mode. A full `--backfill` replay (1,516,948 readings) was sent
while the worker stored and scored it with both detectors (`rules_and_isolation_forest`); the
database already held about two million readings from earlier runs (1.7 GB) and grew by the
new run during the measurement. Worker and
Postgres read at 22:13 and 22:14 while the worker was busy, the replayer at 22:06 while
sending. Windows was short of memory (0.6 to 1.8 GB free, other applications open), so working
sets of idle parts were trimmed; private bytes are given too.

| Part | Working set | Private |
|---|---|---|
| Postgres container (`docker stats`, limit 512 MB) | 334 to 338 MB | |
| WSL virtual machine (`vmmemWSL`, includes Postgres) | 1,138 to 1,207 MB | about 2,000 MB |
| Docker Desktop processes | about 290 MB | |
| Backend: `uvicorn --reload` (reloader and server) | 118 MB | 102 MB |
| `uv run` launchers (server and worker) | 34 MB | 83 MB |
| Worker (`python -m app.worker`), storing and scoring | 88 MB | 66 MB |
| Replayer (`python -m app.replayer --backfill`) | 74 MB | 52 MB |
| Web: `next dev` (3 Node processes) | 83 to 130 MB (trimmed) | 751 MB |
| **Total for the project, replayer finished** | **about 1.9 GB** | **about 2.5 GB counting `next dev` private** |

Compared with M2: the worker with both detectors loaded holds 66 MB private, against 62 MB
without detection, so the model costs little. Most of the growth is Postgres and the WSL machine
caching a much larger database (two to three and a half million readings instead of 50,000).
By design the worker scores at most one day of windows per run and pass, which bounds its memory
whatever the length of a replay; the two readings a minute apart were equal.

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
- M5 adds an optional local LLM through Ollama. It will be the largest part by far, which is
  why it stays optional (Compose profile).
- Old replay runs stay in the database and Postgres caches them. Deleting runs that are no
  longer needed would shrink the WSL machine's memory.
