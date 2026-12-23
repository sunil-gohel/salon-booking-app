import { joinWords } from './format.js'

const NO_HOURS = 'Without hours there are no free times'

/**
 * What keeps customers from booking, in the order of the setup (O2): one reason and one action per gap.
 * @param {string[]} gaps  setupGaps of the API
 * @param {object[]} [staff]  to name the stylist; without: nothing is said about the staff
 * @param {object[]} [services]  to tell "none yet" from "all hidden"
 * @returns {{ gap: string, reason: string, action: string, hint: string, to: string, step: number, sheet?: object }[]}
 *   reason: part of a sentence; hint: the second line of a row; to: its page; step: its step of O2; sheet: the sheet of O2 that does it, if it is one single thing
 */
export function thingsToDo(gaps, staff, services) {
  const active = staff?.filter((s) => s.isActive)
  const noHours = active?.find((s) => !s.weeklyHours.length)
  const stylist = !active?.length ? { reason: 'you have no stylist yet', action: 'Add a stylist', hint: 'Customers book the time of a stylist', sheet: { name: 'staff' } }
    : noHours ? { reason: `${noHours.name} has no working hours`, action: `Add hours for ${noHours.name}`, hint: NO_HOURS, sheet: { name: 'staff', person: noHours } }
      : { reason: "no stylist's hours and services fit your opening hours", action: 'Check your stylists', hint: 'Their hours and services do not fit your opening hours' }
  const service = services?.length === 0 ? { reason: 'you have no service yet', action: 'Add a service', hint: 'Customers have nothing to choose yet', sheet: { name: 'service' } }
    : { reason: 'no service is shown online', action: 'Show a service online', hint: 'All services are hidden right now' }
  // Every service hidden also means that no stylist can be booked: one cause, one reason.
  const onlyServices = gaps.includes('services') && active?.some((s) => s.weeklyHours.length)
  const closed = gaps.includes('openingHours')
  return [
    closed && { gap: 'openingHours', reason: 'your salon has no opening hours', action: 'Set opening hours', hint: NO_HOURS, to: '/owner/settings', step: 1, sheet: { name: 'hours' } },
    gaps.includes('services') && { gap: 'services', ...service, to: '/owner/services', step: 2 },
    // A new stylist starts with the opening hours: without them the sheet would start with a week off.
    gaps.includes('staff') && staff && !onlyServices && { gap: 'staff', ...stylist, to: '/owner/staff', step: 3, ...(closed && { sheet: undefined }) },
  ].filter(Boolean)
}

/** "Shreya has no working hours and no service is shown online" as the start of a sentence. */
export function whyNot(things) {
  const why = joinWords(things.map((t) => t.reason), 'and')
  return why && `${why[0].toUpperCase()}${why.slice(1)}`
}
