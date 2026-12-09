import { LABRecord, RABRecord, TransaksiRecord } from '../types';
import { BULAN_NAMES } from './formatters';

export const NO_TAG_LABEL = 'Tanpa Golongan';
export const AUTO_INCOME_TAG_LABEL = 'Anggaran';

export interface PeriodLike {
  id?: string;
  bulan?: string;
  tahun?: number | string;
  tanggal?: string;
  createdAt?: string;
}

/**
 * Resolves a 0-based month index (0 = Januari .. 11 = Desember) from Indonesian month names
 * or numeric month representations. Returns -1 when unrecognized.
 */
export function getMonthOrderIndex(bulan: string | number | null | undefined): number {
  if (typeof bulan === 'number' && Number.isFinite(bulan)) {
    const n = Math.trunc(bulan);
    return n >= 1 && n <= 12 ? n - 1 : -1;
  }

  const clean = String(bulan || '').trim().toLowerCase();
  if (!clean) return -1;

  const exactIdx = BULAN_NAMES.findIndex((b) => b.toLowerCase() === clean);
  if (exactIdx >= 0) return exactIdx;

  // Handle numeric strings ("1".."12" or "01".."12")
  if (/^\d{1,2}$/.test(clean)) {
    const num = parseInt(clean, 10);
    if (num >= 1 && num <= 12) return num - 1;
  }

  // Handle composite month strings (e.g., "November - Desember") by picking the latest month mentioned
  let bestIdx = -1;
  BULAN_NAMES.forEach((name, idx) => {
    if (clean.includes(name.toLowerCase())) {
      bestIdx = idx;
    }
  });
  return bestIdx;
}

/**
 * Comparator sorting LAB / RAB records from newest period to oldest period:
 * tahun desc -> bulan index desc -> tanggal surat desc -> createdAt desc -> id desc.
 */
export function comparePeriodDesc(a: PeriodLike, b: PeriodLike): number {
  const yearA = Number(a?.tahun) || 0;
  const yearB = Number(b?.tahun) || 0;
  if (yearB !== yearA) return yearB - yearA;

  const monthA = getMonthOrderIndex(a?.bulan);
  const monthB = getMonthOrderIndex(b?.bulan);
  if (monthB !== monthA) return monthB - monthA;

  const dateCmp = String(b?.tanggal || '').localeCompare(String(a?.tanggal || ''));
  if (dateCmp !== 0) return dateCmp;

  const createdCmp = String(b?.createdAt || '').localeCompare(String(a?.createdAt || ''));
  if (createdCmp !== 0) return createdCmp;

  return String(b?.id || '').localeCompare(String(a?.id || ''));
}

/**
 * Returns a new array sorted from the newest reporting period to the oldest.
 */
export function sortRecordsByPeriodDesc<T extends PeriodLike>(records: T[]): T[] {
  if (!Array.isArray(records) || records.length === 0) return [];
  return [...records].sort(comparePeriodDesc);
}

/**
 * Returns the newest LAB period record (or null if empty).
 */
export function getNewestLAB(labList: LABRecord[]): LABRecord | null {
  const sorted = sortRecordsByPeriodDesc(labList);
  return sorted.length > 0 ? sorted[0] : null;
}

/**
 * Returns the newest RAB period record (or null if empty).
 */
export function getNewestRAB(rabList: RABRecord[]): RABRecord | null {
  const sorted = sortRecordsByPeriodDesc(rabList);
  return sorted.length > 0 ? sorted[0] : null;
}

/**
 * Extracts unique, trimmed transaction tag/golongan options from the newest RAB's items.
 */
export function getTagOptionsFromNewestRAB(rabList: RABRecord[]): {
  sourceRab: RABRecord | null;
  options: string[];
} {
  const sourceRab = getNewestRAB(rabList);
  if (!sourceRab || !Array.isArray(sourceRab.items)) {
    return { sourceRab, options: [] };
  }

  const seen = new Set<string>();
  const options: string[] = [];

  for (const item of sourceRab.items) {
    const label = String(item?.rincian || '').trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      options.push(label);
    }
  }

  return { sourceRab, options };
}

export interface TagRekapGroup {
  tagKey: string;
  tagLabel: string;
  isUntagged: boolean;
  isAutoIncome: boolean;
  count: number;
  totalMasuk: number;
  totalKeluar: number;
  totalActivity: number;
  rabAnggaran: number | null;
  transactions: TransaksiRecord[];
}

export interface TagRekapResult {
  groups: TagRekapGroup[];
  totalTransactions: number;
  taggedCount: number;
  untaggedCount: number;
  grandTotalMasuk: number;
  grandTotalKeluar: number;
  grandTotalActivity: number;
}

/**
 * Returns the effective group label used on the Rekap screen for a transaction.
 * Income transactions (masuk > 0, keluar <= 0) automatically map to "Anggaran".
 */
export function getEffectiveRekapTagLabel(trx: TransaksiRecord): string {
  const masuk = Math.round(Number(trx.masuk) || 0);
  const keluar = Math.round(Number(trx.keluar) || 0);
  if (masuk > 0 && keluar <= 0) {
    return AUTO_INCOME_TAG_LABEL;
  }
  const rawTag = String(trx.tag || '').trim();
  return rawTag.length > 0 ? rawTag : NO_TAG_LABEL;
}

/**
 * Finds the best matching RAB for comparison: exact bulan + tahun match if provided,
 * otherwise falls back to the newest RAB.
 */
export function findMatchingRABForPeriod(
  rabList: RABRecord[],
  targetLab?: LABRecord | null
): RABRecord | null {
  if (!Array.isArray(rabList) || rabList.length === 0) return null;
  if (targetLab) {
    const targetMonthIdx = getMonthOrderIndex(targetLab.bulan);
    const targetYear = Number(targetLab.tahun) || 0;
    const matching = sortRecordsByPeriodDesc(
      rabList.filter((r) => {
        const sameYear = (Number(r.tahun) || 0) === targetYear;
        const rMonthIdx = getMonthOrderIndex(r.bulan);
        const sameMonth =
          targetMonthIdx >= 0 && rMonthIdx >= 0
            ? rMonthIdx === targetMonthIdx
            : String(r.bulan || '').trim().toLowerCase() ===
              String(targetLab.bulan || '').trim().toLowerCase();
        return sameYear && sameMonth;
      })
    );
    if (matching.length > 0) return matching[0];
  }
  return getNewestRAB(rabList);
}

/**
 * Groups transactions by their tag/golongan and sums incoming/outgoing amounts per group.
 * Income transactions (masuk > 0, keluar <= 0) automatically group under "Anggaran" without requiring a tag.
 * Untagged expense transactions are grouped under "Tanpa Golongan".
 */
export function groupTransactionsByTag(
  transactions: TransaksiRecord[],
  options: {
    rabForComparison?: RABRecord | null;
    typeFilter?: 'all' | 'masuk' | 'keluar';
  } = {}
): TagRekapResult {
  const typeFilter = options.typeFilter || 'all';
  const rabForComparison = options.rabForComparison || null;

  // Build map of RAB item label (lowercase) -> { label, totalBudget }
  const rabItemMap = new Map<string, { label: string; jumlah: number }>();
  if (rabForComparison && Array.isArray(rabForComparison.items)) {
    for (const item of rabForComparison.items) {
      const label = String(item?.rincian || '').trim();
      if (!label) continue;
      const key = label.toLowerCase();
      const prev = rabItemMap.get(key);
      const amount = Math.round(Number(item?.jumlah) || 0);
      if (prev) {
        prev.jumlah += amount;
      } else {
        rabItemMap.set(key, { label, jumlah: amount });
      }
    }
  }

  const filtered = (transactions || []).filter((t) => {
    if (typeFilter === 'masuk') return (Number(t.masuk) || 0) > 0;
    if (typeFilter === 'keluar') return (Number(t.keluar) || 0) > 0;
    return true;
  });

  const groupMap = new Map<string, TagRekapGroup>();
  let grandTotalMasuk = 0;
  let grandTotalKeluar = 0;
  let taggedCount = 0;
  let untaggedCount = 0;

  for (const trx of filtered) {
    const masuk = Math.round(Number(trx.masuk) || 0);
    const keluar = Math.round(Number(trx.keluar) || 0);
    const isAutoIncome = masuk > 0 && keluar <= 0;
    const rawTag = String(trx.tag || '').trim();
    const isUntagged = !isAutoIncome && rawTag.length === 0;
    const normalizedKey = isAutoIncome
      ? '__anggaran__'
      : isUntagged
      ? '__untagged__'
      : rawTag.toLowerCase();
    const matchedRabItem =
      !isAutoIncome && !isUntagged ? rabItemMap.get(normalizedKey) : undefined;
    const displayLabel = isAutoIncome
      ? AUTO_INCOME_TAG_LABEL
      : isUntagged
      ? NO_TAG_LABEL
      : matchedRabItem?.label || rawTag;

    grandTotalMasuk += masuk;
    grandTotalKeluar += keluar;
    if (isUntagged) {
      untaggedCount += 1;
    } else {
      taggedCount += 1;
    }

    const existing = groupMap.get(normalizedKey);
    if (existing) {
      existing.count += 1;
      existing.totalMasuk += masuk;
      existing.totalKeluar += keluar;
      existing.totalActivity += masuk + keluar;
      existing.transactions.push(trx);
    } else {
      groupMap.set(normalizedKey, {
        tagKey: normalizedKey,
        tagLabel: displayLabel,
        isUntagged,
        isAutoIncome,
        count: 1,
        totalMasuk: masuk,
        totalKeluar: keluar,
        totalActivity: masuk + keluar,
        rabAnggaran: matchedRabItem ? matchedRabItem.jumlah : null,
        transactions: [trx],
      });
    }
  }

  const groups = Array.from(groupMap.values()).map((group) => ({
    ...group,
    transactions: [...group.transactions].sort((a, b) => {
      const dateCmp = String(b.tanggal || '').localeCompare(String(a.tanggal || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    }),
  }));

  groups.sort((a, b) => {
    if (a.isUntagged !== b.isUntagged) return a.isUntagged ? 1 : -1;
    if (typeFilter === 'masuk') {
      if (b.totalMasuk !== a.totalMasuk) return b.totalMasuk - a.totalMasuk;
    } else if (typeFilter === 'keluar') {
      if (b.totalKeluar !== a.totalKeluar) return b.totalKeluar - a.totalKeluar;
    } else {
      if (b.totalActivity !== a.totalActivity) return b.totalActivity - a.totalActivity;
    }
    return a.tagLabel.localeCompare(b.tagLabel, 'id-ID');
  });

  return {
    groups,
    totalTransactions: filtered.length,
    taggedCount,
    untaggedCount,
    grandTotalMasuk,
    grandTotalKeluar,
    grandTotalActivity: grandTotalMasuk + grandTotalKeluar,
  };
}
