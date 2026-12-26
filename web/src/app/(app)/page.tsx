import { redirect } from "next/navigation";

// The overview dashboard arrives in M8 (docs/frontend/screen-map.md); until then, machines.
export default function HomePage() {
  redirect("/machines");
}
