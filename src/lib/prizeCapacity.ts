/**
 * Nested prize capacity via parentPrizeId, any depth.
 * Example: First/Second/Third/Runner-Up ⊂ Shortlist ⊂ Longlist.
 * An award consumes a slot on its prize and every ancestor.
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

/** Awards on this prize plus all descendants. */
export function nestAwardedCount(
  parent: PrizeCapacityRef,
  prizes: PrizeCapacityRef[],
  awarded: Map<string, number>
): number {
  return (
    (awarded.get(parent.id) ?? 0) +
    descendantAwardedCount(parent.id, prizes, awarded)
  );
}

/**
 * Max exact awards still allowed for this prize given current assignments.
 * Parent prizes shrink as any descendant is awarded; leaves use their own quantity.
 */
export function exactPrizeCap(
  prize: PrizeCapacityRef,
  prizes: PrizeCapacityRef[],
  awarded: Map<string, number>
): number {
  const children = childPrizes(prizes, prize.id);
  if (children.length === 0) {
    return prize.quantity;
  }
  return Math.max(
    0,
    prize.quantity - descendantAwardedCount(prize.id, prizes, awarded)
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
 * Whether another exact award of `prize` is blocked.
 * Pass `ignorePrizeId` when the book already holds a prize (free that slot first).
 */
export function isPrizeAtCapacity(
  prize: PrizeCapacityRef,
  prizes: PrizeCapacityRef[],
  awarded: Map<string, number>,
  opts?: { ignorePrizeId?: string | null }
): boolean {
  const adjusted = withIgnoredAward(awarded, opts?.ignorePrizeId);
  const exactAwarded = adjusted.get(prize.id) ?? 0;
  if (exactAwarded >= exactPrizeCap(prize, prizes, adjusted)) {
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
 * Finalise denominator: root prize quantities (e.g. Longlist when
 * prizes ⊂ Shortlist ⊂ Longlist). Child quantities are covered by the root.
 */
export function totalPlacementSlots(prizes: PrizeCapacityRef[]): number {
  return prizes
    .filter((prize) => prize.parentPrizeId == null)
    .reduce((sum, prize) => sum + prize.quantity, 0);
}

/**
 * Prize ids that count toward Finalise: each root nest and its descendants.
 */
export function finalisePlacementPrizeIds(
  prizes: PrizeCapacityRef[]
): Set<string> {
  const roots = prizes.filter((prize) => prize.parentPrizeId == null);
  if (roots.length === 0) {
    return new Set(prizes.map((prize) => prize.id));
  }
  const ids = new Set<string>();
  for (const root of roots) {
    for (const id of prizeSubtreeIds(root.id, prizes)) ids.add(id);
  }
  return ids;
}

/** How many assigned prizes count toward Finalise readiness. */
export function countFinalisePlacements(
  prizeIds: Iterable<string | null | undefined>,
  prizes: PrizeCapacityRef[]
): number {
  const allowed = finalisePlacementPrizeIds(prizes);
  let total = 0;
  for (const prizeId of prizeIds) {
    if (prizeId && allowed.has(prizeId)) total += 1;
  }
  return total;
}

function hasChildPrizes(
  prize: PrizeCapacityRef,
  prizes: PrizeCapacityRef[]
): boolean {
  return prizes.some((child) => child.parentPrizeId === prize.id);
}

/**
 * Chip label counts: parents show nest occupancy / quantity
 * (children count toward the parent); leaves show exact awards / quantity.
 */
export function prizeDisplayCounts(
  prize: PrizeCapacityRef,
  prizes: PrizeCapacityRef[],
  awarded: Map<string, number>
): { current: number; max: number } {
  if (hasChildPrizes(prize, prizes)) {
    return {
      current: nestAwardedCount(prize, prizes, awarded),
      max: prize.quantity,
    };
  }
  return {
    current: awarded.get(prize.id) ?? 0,
    max: prize.quantity,
  };
}
