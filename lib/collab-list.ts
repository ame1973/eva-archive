interface ListingRecord {
  publishedAt?: string | null;
  eventPeriod?: { start: string } | null;
  order: number;
  gameArchive?: boolean;
}

/** Partial dates sort after full dates in their year or month. */
export function collabSortDate(record: ListingRecord): string {
  return record.publishedAt ?? record.eventPeriod?.start ?? '';
}

export function compareCollabNewestFirst(a: ListingRecord, b: ListingRecord): number {
  return collabSortDate(b).localeCompare(collabSortDate(a)) || a.order - b.order;
}

export function listedCollabs<T extends ListingRecord>(records: readonly T[]): T[] {
  return records.filter((record) => !record.gameArchive).sort(compareCollabNewestFirst);
}
