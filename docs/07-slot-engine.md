# 07 — Slot engine (Phase 3 · Step 3)

The slot engine answers one question:
> "For these services, on this day, at which start times can a stylist take this customer **without any overlap**?"

It powers C5 (DateChip free count + TimeSlotChips), O5 ("Who's free now?") and the late-payment re-book offer (C8).
It **suggests** times. The final truth is the hold insert into `timeblocks` (unique index, see `06-database-schema.md`): if two people pick the same time, the second insert fails and gets nearby times.

## 1. Inputs and output

```text
input:
  salonId
  serviceIds      e.g. [haircut (45 min), hair spa (60 min)]
  staffId | "any"
  date            "2026-12-15" (salon local date)
  now             current time (UTC)

output:
  [
    { start: "10:30", startUtc: "2026-12-15T05:00:00Z", staffId, group: "Morning" },
    ...
  ]
```

## 2. Rules (all must be true for a start time)

1. Salon is open that weekday and the date is not in `closedDates`.
2. The date is within `bookingWindowDays` (14) from today.
3. The stylist can do **all** selected services (`staff.serviceIds`).
4. The stylist is not on leave that date.
5. The whole visit fits inside **both** the salon's opening hours and the stylist's working hours.
6. The visit does not touch a break.
7. None of the needed 15-minute blocks is taken in `timeblocks` (ignore hold blocks whose `expiresAt` is already in the past; the TTL cleaner can be up to ~1 minute late).
8. The start is at least **30 minutes from now** (lead time, so the salon is not surprised).
9. Start times are on the 15-minute grid (:00, :15, :30, :45).

Visit length: `total = sum(durationMin)`, `blocksNeeded = ceil(total / 15)`.

## 3. Algorithm (one stylist, one day)

```text
1. If rule 1, 2, 3 or 4 fails → return []
2. window = overlap(salon hours that weekday, stylist hours that weekday)
        e.g. salon 10:00–21:00, Shreya 10:00–20:00 → 10:00–20:00
3. blocks = every 15-min start inside window
        10:00, 10:15, … 19:45  (40 blocks)
4. mark each block FREE or BUSY:
        BUSY if it overlaps a break
        BUSY if it is in timeblocks for this stylist
        BUSY if it starts before now + 30 min
5. walk through blocks; a start s is valid if
        the next blocksNeeded blocks (s, s+15, …) are all FREE
        and all of them are inside window
6. return valid starts, each tagged Morning (< 12:00) / Afternoon (12:00–16:59) / Evening (≥ 17:00)
```

A day has at most ~50 blocks, so this loop is tiny. No clever data structures needed.

## 4. Worked example

Shreya, **Monday 14 Dec**, Haircut & blow dry (45) + Hair spa (60) = **105 min → 7 blocks**. Now = 08:00.

| Input | Value |
|---|---|
| Salon hours (Mon) | 10:00 – 21:00 |
| Shreya hours (Mon) | 10:00 – 20:00 → window 10:00 – 20:00 |
| Shreya break (Mon) | 14:00 – 15:00 |
| Taken blocks | 10:00–10:30 (Rahul), 16:00–16:30 (Sana) |

Block map (each cell = 15 min, `·` free, `B` booked, `■` break):

```text
10:00 B B · · · · · · · · · · · · · ·  (10:00–13:45)
14:00 ■ ■ ■ ■ · · · · B B · · · · · ·  (14:00–17:45)
18:00 · · · · · · · ·                  (18:00–19:45)
```

Checking starts (need 7 free blocks in a row):

| Start | Needs until | Result | Why |
|---|---|---|---|
| 10:00 | 11:45 | ✗ | 10:00 is booked |
| 10:30 | 12:15 | ✓ | |
| 12:15 | 14:00 | ✓ | ends exactly when the break starts |
| 12:30 | 14:15 | ✗ | touches the break |
| 15:00 | 16:45 | ✗ | hits Sana at 16:00 |
| 15:15 | 17:00 | ✗ | hits Sana at 16:00 |
| 16:30 | 18:15 | ✓ | |
| 18:15 | 20:00 | ✓ | ends exactly at closing for Shreya |
| 18:30 | 20:15 | ✗ | past her working hours |

Valid starts: **10:30 … 12:15** (8 starts, Morning/Afternoon) and **16:30 … 18:15** (8 starts, Afternoon/Evening) → **16 free starts**. The DateChip for Mon 14 shows "16 free".

## 5. "Any stylist"

1. Find stylists who can do all selected services and work that day.
2. Run §3 for each.
3. Merge by start time. If several stylists are free at the same time, pick one with this tie-break:
   1. the stylist the customer had last time at this salon (same phone), else
   2. the stylist with the **fewest booked minutes that day** (spreads work fairly), else
   3. `sortOrder`.
4. Show each time once. The confirmation says who it is ("10:30 with Ravi").

C4 "Any available · fastest" = the earliest start from this merged list.

## 6. Date strip (14 days)

For C5's DateChips: run the engine for each of the next 14 days and show the count of free starts (or "Full" / "Closed").
To stay fast on the free database, do **one** query for all `timeblocks` of the eligible stylists in the 14-day range, group them by stylist and day in memory, then run §3 per day. Result: 3 small queries per request (services, staff, timeblocks), not 14 × N.

## 7. Walk-in: "Who's free now?" (O5)

Same engine with `date = today`, lead time **0**, start = the next 15-minute mark (e.g. 10:40 → 10:45). A stylist is "Free now" if that start is valid; otherwise show their next valid start ("Free at 12:15").

## 8. Pseudo-code

```js
// times inside the function are minutes from local midnight (600 = 10:00)
function freeStarts({ window, breaks, takenStarts, totalMin, earliestStart }) {
  const BLOCK = 15
  const need = Math.ceil(totalMin / BLOCK)
  const blocks = []
  for (let t = window.start; t + BLOCK <= window.end; t += BLOCK) {
    const inBreak = breaks.some(b => t < b.end && t + BLOCK > b.start)
    const taken = takenStarts.has(t)
    const tooSoon = t < earliestStart
    blocks.push({ t, free: !inBreak && !taken && !tooSoon })
  }
  const result = []
  for (let i = 0; i + need <= blocks.length; i++) {
    let ok = true
    for (let j = i; j < i + need; j++) if (!blocks[j].free) { ok = false; break }
    if (ok) result.push(blocks[i].t)
  }
  return result
}
```

- `window` = overlap of salon and stylist hours, in minutes.
- `takenStarts` = a `Set` of block starts from `timeblocks` (converted from UTC to local minutes).
- `earliestStart` = now + 30 min in local minutes (or 0 / no limit for other days).
- The wrapper converts back to UTC with `dayjs.tz(date + time, salon.timezone)` and adds the Morning / Afternoon / Evening group.

Keep `freeStarts` a **pure function** (no database, no dates): easy to unit test.

## 9. Edge cases

| Case | Behaviour |
|---|---|
| Visit longer than any free stretch (e.g. Keratin 3h on a busy day) | Day shows "Full" for this selection; C5 message "No time fits 3h today. Try another day or stylist." |
| Stylist on leave / no hours that weekday | Not considered; if no one is left the day is "Full" |
| Salon closed date | DateChip "Closed" (strike-through) |
| Today, it's 19:50 | Lead time removes everything → today "Full" |
| Hold expired 30 s ago but TTL not run yet | Ignored because `expiresAt < now` (rule 7) |
| Two customers pick the same time | Engine shows it to both; first hold insert wins, second gets 409 + nearby times |
| Price/duration changed by owner | Engine uses current service durations; existing bookings keep their snapshot |
| Timezone | IST has no daylight saving, but always convert through `salon.timezone` so it would work elsewhere |

## 10. Unit tests to write first (Vitest)

| # | Case | Expected |
|---|---|---|
| 1 | Empty day 10:00–20:00, 60 min | starts 10:00 … 19:00 (37) |
| 2 | Worked example above | 16 starts, first 10:30, last 18:15 |
| 3 | Visit ends exactly at break start | allowed |
| 4 | Visit overlaps break by 15 min | not allowed |
| 5 | 20-min service | needs 2 blocks |
| 6 | Lead time: now 11:10 on the same day | first start ≥ 11:45 |
| 7 | Visit longer than window | [] |
| 8 | "Any" with two stylists free at 10:30 | picks the one with fewer booked minutes |

These tests are the first code we write in Claude Code: the core rule of the product gets tested before any screen exists.

## 11. Decisions in this step
1. 15-minute grid, 30-minute lead time, Morning / Afternoon / Evening groups.
2. Engine suggests; the unique `timeblocks` index decides.
3. "Any stylist" tie-break: same stylist as last time → fewest booked minutes → sort order.
4. 14-day strip from one `timeblocks` query, computed in memory.
5. `freeStarts` is a pure function with unit tests written first.
