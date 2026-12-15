/**
 * "Any stylist": when several stylists are free at the same start,
 * pick one (docs/07 §5):
 *   1. the stylist the customer had last time, else
 *   2. the one with the fewest booked minutes that day (fair spread), else
 *   3. the lowest sortOrder.
 *
 * @param {{staffId: string, bookedMin: number, sortOrder: number}[]} candidates
 * @param {string} [lastStaffId]  stylist from the customer's previous visit
 * @returns {object | null} the chosen candidate, or null if there are none
 */
export function pickStylist(candidates, lastStaffId) {
  const previous = candidates.find((c) => c.staffId === lastStaffId)
  if (previous) return previous

  const sorted = [...candidates].sort(
    (a, b) => a.bookedMin - b.bookedMin || a.sortOrder - b.sortOrder,
  )
  return sorted[0] ?? null
}
