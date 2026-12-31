# Resource usage

The project must run on a 16 GB laptop next to an editor and a browser (`docs/requirements.md`).
Measure again at the end of each milestone that adds a running part.

## M1 (2026-12-26)

Machine: Windows 11, i5-1245U, 16 GB RAM. Development mode, as described in `docs/development.md`:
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

## M4 (2026-12-29)

Same machine and development mode, now with Ollama (native Windows install) holding
`nomic-embed-text` after a search, the worker idle, the knowledge page in use, and the database
from M3. One reading at 13:57; 2.1 GB of 15.7 GB free, other applications open, so idle parts
were trimmed.

| Part | Working set | Private |
|---|---|---|
| Postgres container (`docker stats`, limit 512 MB) | 207 MB | |
| WSL virtual machine (`vmmemWSL`, includes Postgres) | 513 MB | 1,569 MB |
| Docker Desktop processes | about 260 MB | |
| Backend: `uvicorn --reload` (reloader and server) | 110 MB | 92 MB |
| `uv run` launchers (server and worker) | 38 MB | 84 MB |
| Worker (`python -m app.worker`), idle | 24 MB | 63 MB |
| Web: `next dev` (4 Node processes) | 486 MB | 868 MB |
| Ollama: tray app and server | 50 MB | 126 MB |
| Ollama: model runner (`llama-server`, `nomic-embed-text` loaded) | 286 MB | 407 MB |
| **Total for the project** | **about 1.8 GB** | **about 2.1 GB counting `next dev` private** |

Compared with M3: the backend did not grow with the knowledge module (92 MB private, 102 MB in
M3). The new part is Ollama, about 340 MB working set with the model loaded (Ollama
reports 390 MB for the model). Ollama unloads the model after 5 idle minutes, so between
searches it costs about 50 MB. Postgres and the WSL machine are smaller than in M3 because no
replay was running.

## M5 (2026-12-30)

Same machine. The new part is the language model that writes explanations (`llama3.2:3b` through
Ollama, 4,096-token context). Read at 17:53 while it wrote an answer to a prompt about as long as
an evidence package. The laptop ran on battery with other applications open.

| Part | Working set | Private |
|---|---|---|
| Ollama: model runner (`llama3.2:3b` loaded) | 2,467 MB | 2,566 MB |
| Ollama: tray app and server | 53 MB | 129 MB |
| Postgres container (`docker stats`, limit 512 MB) | 153 MB | |
| WSL virtual machine (`vmmemWSL`, includes Postgres) | 497 MB | 1,526 MB |
| Docker Desktop processes | about 320 MB | |
| Web: `next dev` (4 Node processes), idle | 36 MB (trimmed) | 864 MB |
| **Free memory of the machine** | **2,565 MB before, 434 MB while writing** | |

The API and the worker are missing here: that day Windows Smart App Control started to block the
database driver on this laptop, so neither could run outside Docker. See the next section.

The model is the largest part by far and leaves the laptop nearly full while it writes, so only
one explanation runs at a time. Ollama unloads it after 10 idle minutes. Without Ollama the rest
works, and an investigation shows its evidence alone. ADR-0013 measured 3.1 GB working set for the
same model at the end of twelve cases, so plan for about 3 GB.

## The whole app in Docker (2026-12-30)

Production builds, started with `docker compose --profile app up`, the database from M3 (3.5 million
readings), all parts idle. One reading of `docker stats`; each container is limited to 512 MB.

| Container | Memory |
|---|---|
| Web (standalone Next.js server) | 41 MB |
| API | 72 MB |
| Worker, detectors loaded, explanation thread idle | 54 MB |
| Postgres | 335 MB |
| **Total** | **about 500 MB** |

This replaces `next dev` (864 MB private) with 41 MB. The WSL machine itself was at 2.7 GB just after
the images were built; Linux keeps file caches there and gives them back slowly, so this is not
what the app needs. Images: backend 363 MB, web 299 MB, tests 458 MB.

## How to measure

```powershell
docker stats --no-stream --format "{{.Name}} {{.MemUsage}}"
Get-Process vmmemWSL, "Docker Desktop", com.docker.backend | Select-Object ProcessName, @{n="MB";e={[int]($_.WorkingSet64/1MB)}}
```

For the backend and web servers, add up the working sets of the process tree that serves port
8000 and port 3000 (`Get-NetTCPConnection -LocalPort 3000` gives the process id).

## Notes

- `next dev` is the largest part outside Docker. Run it only while changing the web app.
- Ollama runs directly on Windows, not in Docker: a container would put the model's memory into
  the WSL machine and need a second download, for no gain on this laptop.
- Old replay runs stay in the database and Postgres caches them. Deleting runs that are no
  longer needed would shrink the WSL machine's memory.
