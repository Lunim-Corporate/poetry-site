
import type { Metadata } from "next";
import { SliceZone } from "@prismicio/react";
import { auth } from "@/auth";
import { createClient } from "@/prismicio";
import { components } from "@/slices";
import { partitionSlices } from "@/utils/slices";
import { generateMetaDataInfo } from "@/utils/generateMetaDataInfo";
import type {
  PrismicMetaFields,
  PrismicSlice,
  ListingSliceData,
} from "@/types";
import EnterPageClient from "./EnterPageClient";
import {
  getCompetitionClosedMessage,
  isCompetitionClosed,
} from "./constants";
import { getCurrentCompetition } from "@/lib/competition";
import { getCompetitionEntryPrices } from "@/lib/entryPrices";

export const revalidate = 60;

export default async function EnterPage() {
  // Retrieve the current authenticated session
  const session = await auth();

  const client = createClient();
  const [doc, competition] = await Promise.all([
    client.getSingle("enter_page").catch(() => null),
    getCurrentCompetition(),
  ]);

  const data = (doc?.data ?? {}) as Record<string, unknown>;
  const slices: PrismicSlice[] =
    (data.slices as PrismicSlice[]) ?? [];

  const competitionClosed = competition
    ? isCompetitionClosed(competition.startDate, competition.endDate)
    : true;
  const competitionClosedMessage = competition
    ? getCompetitionClosedMessage(competition.startDate, competition.endDate)
    : "The competition is now closed.";

  const entryPrices = competition
    ? await getCompetitionEntryPrices(competition.id)
    : null;

  const heroSliceType = competitionClosed
    ? "closed_hero"
    : "hero";

  const hero = slices.filter(
    (s) => s.slice_type === heroSliceType
  );

  const { extra } = partitionSlices(slices, ["listing"]);

  const rulesSlice = extra.find(
    (s) => s.slice_type === "listing"
  ) as ListingSliceData | undefined;

  const rulesItems = rulesSlice?.primary?.items;
  const rulesTitle = rulesSlice?.primary?.title;
  const rulesCopy = rulesSlice?.primary?.copy;

  return (
    <>
      {hero.length > 0 && (
        <SliceZone slices={hero} components={components} />
      )}

      <EnterPageClient
        competitionClosed={competitionClosed}
        competitionClosedMessage={competitionClosedMessage}
        priceSingleBook={entryPrices?.priceSingleBook ?? null}
        priceMultipleBooks={entryPrices?.priceMultipleBooks ?? null}
        rulesTitle={rulesTitle}
        rulesItems={rulesItems}
        rulesCopy={rulesCopy}
        authenticatedUser={
          session?.user
            ? {
                name: session.user.name ?? "",
                email: session.user.email ?? "",
              }
            : null
        }
      />
    </>
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const client = createClient();
  const doc = await client.getSingle("enter_page").catch(() => null);

  return generateMetaDataInfo(
    doc?.data as PrismicMetaFields | undefined,
    "Enter Competition - Maya Poetry Book Awards",
    "Enter your poetry book into the Maya Poetry Book Awards competition."
  );
}
