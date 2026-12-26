import { execFileSync } from "node:child_process";
import path from "node:path";

/** Removes the throwaway database after the run. */
export default function teardown() {
  execFileSync("uv", ["run", "python", "scripts/e2e_server.py", "drop"], {
    cwd: path.resolve(__dirname, "../../backend"),
    stdio: "inherit",
  });
}
