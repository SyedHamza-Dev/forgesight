import { e2eServer, stopContainer } from "./backend";

/** Removes the throwaway database after the run. */
export default function teardown() {
  e2eServer("drop");
  stopContainer();
}
