// Slot engine core (docs/07-slot-engine.md).
// Pure functions: no database, no Date objects. All times are minutes from
// the salon's local midnight (600 = 10:00), so they are easy to test.

export const BLOCK_MIN = 15

/**
 * Start times at which one stylist can take a visit of `totalMin` minutes.
 *
 * @param {object} input
 * @param {{start: number, end: number}} input.window  overlap of salon and stylist hours
 * @param {{start: number, end: number}[]} input.breaks  the stylist's breaks that day
 * @param {Set<number>} input.takenStarts  15-min block starts already in `timeblocks`
 * @param {number} input.totalMin  sum of the selected services' durations
 * @param {number} input.earliestStart  now + lead time (0 for future days)
 * @returns {number[]} valid start times, in order
 */
export function freeStarts({ window, breaks, takenStarts, totalMin, earliestStart }) {
  // A 20-min service still needs whole blocks: ceil(20 / 15) = 2 blocks.
  const need = Math.ceil(totalMin / BLOCK_MIN)

  // 1. Cut the window into 15-min blocks and mark each one free or busy.
  const blocks = []
  for (let t = window.start; t + BLOCK_MIN <= window.end; t += BLOCK_MIN) {
    const inBreak = breaks.some((b) => t < b.end && t + BLOCK_MIN > b.start)
    const taken = takenStarts.has(t)
    const tooSoon = t < earliestStart
    blocks.push({ t, free: !inBreak && !taken && !tooSoon })
  }

  // 2. A start is valid if it and the next (need - 1) blocks are all free.
  //    Blocks only exist inside the window, so the visit also ends in time.
  const result = []
  for (let i = 0; i + need <= blocks.length; i++) {
    const visit = blocks.slice(i, i + need)
    if (visit.every((block) => block.free)) result.push(blocks[i].t)
  }
  return result
}

/**
 * "Any stylist": when several stylists are free at the same start,
 * pick one (docs/07 §5):
 *   1. the stylist the customer had last time, else
 *   2. the one with the fewest booked minutes that day (fair spread), else
 *   3. the lowest sortOrder.
 *
 * @param {{staffId: string, bookedMin: number, sortOrder: number}[]} candidates
 * @param {string} [lastStaffId]  stylist from the customer's previous visit
 */
export function pickStylist(candidates, lastStaffId) {
  const previous = candidates.find((c) => c.staffId === lastStaffId)
  if (previous) return previous

  const sorted = [...candidates].sort(
    (a, b) => a.bookedMin - b.bookedMin || a.sortOrder - b.sortOrder,
  )
  return sorted[0] ?? null
}
