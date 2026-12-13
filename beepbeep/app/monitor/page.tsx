import { redirect } from "next/navigation";

/** The monitor became the session map; old links land on the home page to create or join one. */
export default function MonitorPage() {
  redirect("/");
}
