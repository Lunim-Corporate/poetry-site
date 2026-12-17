import { redirect } from "next/navigation";

/** Admin dashboard is role-gated on /dashboard. */
export default function AdminPage() {
  redirect("/dashboard");
}
