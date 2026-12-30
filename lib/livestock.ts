// A vaccination or treatment is due until a later one with the same name is recorded.
export type DueInput = { animal_id: string; kind: string; name: string; record_date: string; next_due: string | null };

export function dueRecords<T extends DueInput>(records: T[], today: string, withinDays = 14): (T & { overdue: boolean })[] {
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + withinDays);
  const until = limit.toISOString().slice(0, 10);
  const key = (r: DueInput) => `${r.animal_id}|${r.kind}|${r.name.trim().toLowerCase()}`;
  return records
    .filter((r) => r.next_due && r.next_due <= until && !records.some((x) => key(x) === key(r) && x.record_date > r.record_date))
    .map((r) => ({ ...r, overdue: r.next_due! < today }))
    .sort((a, b) => a.next_due!.localeCompare(b.next_due!));
}
