const day = (time: Date) => time.toISOString().slice(0, 10)

/**
 * Picks snapshots to delete. Kept are the newest `versions` and the last one from each of the
 * `days` most recent days of editing before today.
 */
export const expiredSnapshots = (
  times: Date[],
  now: Date,
  { versions, days }: { versions: number; days: number },
): Date[] => {
  const sorted = [...times].sort((a, b) => b.getTime() - a.getTime())
  const keep = new Set(sorted.slice(0, versions))
  const lastOfDay = new Map<string, Date>()
  for (const time of sorted) {
    if (day(time) < day(now) && !lastOfDay.has(day(time))) lastOfDay.set(day(time), time)
  }
  for (const time of [...lastOfDay.values()].slice(0, days)) keep.add(time)
  return sorted.filter((time) => !keep.has(time))
}
