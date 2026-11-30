import { isCompetitionClosed } from "@/app/enter/constants";
import { getPoeticPoemsCompetition } from "@/lib/competition";
import Sidebar from "./Sidebar";

interface TwoColumnLayoutProps {
  children: React.ReactNode;
  /** When false, sidebar is desktop-only (page inserts its own mobile placement). */
  stackSidebarOnMobile?: boolean;
  competitionClosed?: boolean;
}

export default async function TwoColumnLayout({
  children,
  stackSidebarOnMobile = true,
  competitionClosed: competitionClosedProp,
}: TwoColumnLayoutProps) {
  let competitionClosed = competitionClosedProp;

  if (competitionClosed === undefined) {
    const competition = await getPoeticPoemsCompetition();
    competitionClosed = competition
      ? isCompetitionClosed(competition.startDate, competition.endDate)
      : true;
  }

  return (
    <section className="py-16 bg-[#FFFDF5]">
      <div className="max-w-6xl mx-auto px-3 sm:px-6">
        <div className="grid gap-12 lg:grid-cols-[1fr_320px] lg:gap-16 items-start">
          <div className="space-y-6">{children}</div>
          <div className={stackSidebarOnMobile ? undefined : "hidden lg:block"}>
            <Sidebar competitionClosed={competitionClosed} />
          </div>
        </div>
      </div>
    </section>
  );
}
