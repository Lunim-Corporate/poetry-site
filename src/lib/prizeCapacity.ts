/**
 * Nested prize capacity via parentPrizeId, any depth.
 * Example: First/Second/Third/Runner-Up ⊂ Shortlist ⊂ Longlist.
 * A prize's assigned count is its own awards plus every descendant's awards,
 * e.g. a First Prize book also counts toward Shortlist and Longlist.
 */

export type PrizeCapacityRef = {
  id: string;
  quantity: number;
  parentPrizeId: string | null;
};

export function countAwardsByPrizeId(
  prizeIds: Iterable<string | null | undefined>
): Map<string, number> {
  const awarded = new Map<string, number>();
  for (const prizeId of prizeIds) {
    if (!prizeId) continue;
    awarded.set(prizeId, (awarded.get(prizeId) ?? 0) + 1);
  }
  return awarded;
}

function childPrizes<T extends PrizeCapacityRef>(
  prizes: T[],
  parentId: string
): T[] {
  return prizes.filter((prize) => prize.parentPrizeId === parentId);
}

/** Awards on all descendants (not including the prize itself). */
function descendantAwardedCount(
  parentId: string,
  prizes: PrizeCapacityRef[],
  awarded: Map<string, number>
): number {
  let total = 0;
  for (const child of childPrizes(prizes, parentId)) {
    total += awarded.get(child.id) ?? 0;
    total += descendantAwardedCount(child.id, prizes, awarded);
  }
  return total;
}

/**
 * Expand placement filter prize ids to include each selected prize and all
 * of its descendants (e.g. Longlist matches Shortlist and named prizes).
 */
export function expandPlacementFilterPrizeIds(
  filterPrizeIds: Iterable<string>,
  prizes: PrizeCapacityRef[]
): Set<string> {
  const ids = new Set<string>();
  for (const filterId of filterPrizeIds) {
    for (const id of prizeSubtreeIds(filterId, prizes)) ids.add(id);
  }
  return ids;
}

/** Collect this prize id plus every descendant id. */
export function prizeSubtreeIds(
  rootId: string,
  prizes: PrizeCapacityRef[]
): Set<string> {
  const ids = new Set<string>([rootId]);
  const stack = [rootId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const child of childPrizes(prizes, current)) {
      if (!ids.has(child.id)) {
        ids.add(child.id);
        stack.push(child.id);
      }
    }
  }
  return ids;
}

/** Assigned count for a prize: its own awards plus all descendants' awards. */
export function nestAwardedCount(
  prize: PrizeCapacityRef,
  prizes: PrizeCapacityRef[],
  awarded: Map<string, number>
): number {
  return (
    (awarded.get(prize.id) ?? 0) +
    descendantAwardedCount(prize.id, prizes, awarded)
  );
}

function withIgnoredAward(
  awarded: Map<string, number>,
  ignorePrizeId: string | null | undefined
): Map<string, number> {
  if (!ignorePrizeId) return awarded;
  const next = new Map(awarded);
  const count = next.get(ignorePrizeId) ?? 0;
  if (count <= 1) next.delete(ignorePrizeId);
  else next.set(ignorePrizeId, count - 1);
  return next;
}

/**
 * A prize is blocked when its assigned count (own + descendants) has reached
 * its quantity, or when any ancestor's has. Pass `ignorePrizeId` when the book
 * already holds a prize: its slot is freed first, so inside a full Longlist a
 * Longlist book can still move up to the Shortlist and a Shortlist book can
 * move back down to the Longlist.
 */
export function isPrizeAtCapacity(
  prize: PrizeCapacityRef,
  prizes: PrizeCapacityRef[],
  awarded: Map<string, number>,
  opts?: { ignorePrizeId?: string | null }
): boolean {
  const adjusted = withIgnoredAward(awarded, opts?.ignorePrizeId);
  if (nestAwardedCount(prize, prizes, adjusted) >= prize.quantity) {
    return true;
  }

  let ancestorId = prize.parentPrizeId;
  while (ancestorId) {
    const ancestor = prizes.find((p) => p.id === ancestorId);
    if (!ancestor) break;
    if (nestAwardedCount(ancestor, prizes, adjusted) >= ancestor.quantity) {
      return true;
    }
    ancestorId = ancestor.parentPrizeId;
  }

  return false;
}

/**
 * Finalise button progress for one prize type: `total` is the summed
 * quantity of prizes of that type; `count` sums each such prize's assigned
 * count (own + descendants), capped at its quantity, so it reaches `total`
 * only when every prize of that type is full.
 */
export function stagePlacementProgress<
  T extends PrizeCapacityRef & { prizeType: string },
>(
  prizeIds: Iterable<string | null | undefined>,
  prizes: T[],
  prizeType: string
): { count: number; total: number } {
  const awarded = countAwardsByPrizeId(prizeIds);
  let count = 0;
  let total = 0;
  for (const prize of prizes) {
    if (prize.prizeType !== prizeType) continue;
    total += prize.quantity;
    count += Math.min(nestAwardedCount(prize, prizes, awarded), prize.quantity);
  }
  return { count, total };
}

/** Placement chip counts: assigned (own + descendants) / quantity. */
export function prizeDisplayCounts(
  prize: PrizeCapacityRef,
  prizes: PrizeCapacityRef[],
  awarded: Map<string, number>
): { current: number; max: number } {
  return {
    current: nestAwardedCount(prize, prizes, awarded),
    max: prize.quantity,
  };
}
