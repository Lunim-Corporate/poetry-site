import type { Metadata } from "next";
import { getCurrentCompetition } from "@/lib/competition";
import AccountAuthPanel from "./AccountAuthPanel";

export async function generateMetadata(): Promise<Metadata> {
  const competition = await getCurrentCompetition();
  const competitionName =
    competition?.name?.trim() || "Maya Poetry Book Awards";

  return {
    title: "My Account",
    description: `Log in or create an account to track your ${competitionName} entry.`,
  };
}

export default function AccountPage() {
  return (
    <section className="py-12 md:py-16 font-sans">
      <div className="max-w-md mx-auto px-6">
        <AccountAuthPanel />
      </div>
    </section>
  );
}
