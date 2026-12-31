import { execFileSync } from "node:child_process";
import path from "node:path";

/**
 * Where the tests' API runs: with uv on this machine (the default, also in CI), or in the
 * "tests" container of compose.yaml when FORGESIGHT_E2E_DOCKER is set. The second way needs no
 * Python here, for example when Windows blocks the database driver.
 */
export const IN_DOCKER = !!process.env.FORGESIGHT_E2E_DOCKER;
export const E2E_PORT = 8001;

const CONTAINER = "forgesight-e2e";
const SCRIPT = ["python", "scripts/e2e_server.py"];
const ROOT = path.resolve(__dirname, "../..");

/** The command that recreates the throwaway database and serves the API, for Playwright. */
export const SERVE = IN_DOCKER
  ? {
      command: `docker compose run --rm --build --name ${CONTAINER} -p 127.0.0.1:${E2E_PORT}:${E2E_PORT} -e E2E_HOST=0.0.0.0 tests ${SCRIPT.join(" ")} serve`,
      cwd: ROOT,
    }
  : { command: `uv run ${SCRIPT.join(" ")} serve`, cwd: path.join(ROOT, "backend") };

/** Runs one action of backend/scripts/e2e_server.py while it serves. */
export function e2eServer(action: "replay" | "arrive" | "quiet" | "alerts" | "explained" | "leak" | "drop", ...values: number[]) {
  const script = [...SCRIPT, action, ...values.map(String)];
  if (IN_DOCKER) execFileSync("docker", ["exec", CONTAINER, ...script], { stdio: "inherit" });
  else execFileSync("uv", ["run", ...script], { cwd: path.join(ROOT, "backend"), stdio: "inherit" });
}

/** Ending the docker command does not always end its container. */
export function stopContainer() {
  if (IN_DOCKER) execFileSync("docker", ["stop", "--time", "2", CONTAINER], { stdio: "ignore" });
}
