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

export interface AnnualMonthBreakdown {
  monthIndex: number;
  monthName: string;
  count: number;
  totalMasuk: number;
  totalKeluar: number;
  transactions: TransaksiRecord[];
}

export interface AnnualTagRekapGroup {
  tagKey: string;
  tagLabel: string;
  isUntagged: boolean;
  isAutoIncome: boolean;
  count: number;
  activeMonthCount: number;
  totalMasuk: number;
  totalKeluar: number;
  totalActivity: number;
  annualRabAnggaran: number | null;
  monthlyBreakdown: AnnualMonthBreakdown[];
}

export interface AnnualMonthTotal {
  monthIndex: number;
  monthName: string;
  count: number;
  totalMasuk: number;
  totalKeluar: number;
}

export interface AnnualRekapResult {
  year: number;
  groups: AnnualTagRekapGroup[];
  monthlyTotals: AnnualMonthTotal[];
  totalTransactions: number;
  activeMonthCount: number;
  grandTotalMasuk: number;
  grandTotalKeluar: number;
  grandTotalActivity: number;
}

function parseYearAndMonthFromISO(rawDate: string | undefined): { year: number; monthIdx: number } | null {
  const match = String(rawDate || '').trim().match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const monthNum = parseInt(match[2], 10);
  if (!Number.isFinite(year) || year < 1900 || year > 2200) return null;
  const monthIdx = monthNum >= 1 && monthNum <= 12 ? monthNum - 1 : 0;
  return { year, monthIdx };
}

/**
 * Resolves the reporting year and 0-based month index for a transaction,
 * preferring its linked LAB period when valid, falling back to trx.tanggal.
 */
export function resolveTransactionYearAndMonth(
  trx: TransaksiRecord,
  labMap: Map<string, LABRecord>
): { year: number; monthIdx: number; monthName: string } | null {
  const linkedLab = trx.idLAB ? labMap.get(trx.idLAB) : undefined;
  if (linkedLab) {
    const labYear = Number(linkedLab.tahun);
    const labMonthIdx = getMonthOrderIndex(linkedLab.bulan);
    if (Number.isFinite(labYear) && labYear >= 1900 && labYear <= 2200 && labMonthIdx >= 0) {
      return {
        year: Math.trunc(labYear),
        monthIdx: labMonthIdx,
        monthName: BULAN_NAMES[labMonthIdx],
      };
    }
  }

  const parsed = parseYearAndMonthFromISO(trx.tanggal);
  if (parsed) {
    return {
      year: parsed.year,
      monthIdx: parsed.monthIdx,
      monthName: BULAN_NAMES[parsed.monthIdx],
    };
  }

  return null;
}

/**
 * Extracts distinct reporting years across LABs, RABs, and transactions, sorted newest-first.
 */
export function getAvailableRekapYears(
  labList: LABRecord[],
  transactions: TransaksiRecord[],
  rabList: RABRecord[] = []
): number[] {
  const yearSet = new Set<number>();

  for (const lab of labList || []) {
    const y = Number(lab?.tahun);
    if (Number.isFinite(y) && y >= 1900 && y <= 2200) {
      yearSet.add(Math.trunc(y));
    }
  }
  for (const rab of rabList || []) {
    const y = Number(rab?.tahun);
    if (Number.isFinite(y) && y >= 1900 && y <= 2200) {
      yearSet.add(Math.trunc(y));
    }
  }
  for (const trx of transactions || []) {
    const parsed = parseYearAndMonthFromISO(trx?.tanggal);
    if (parsed) {
      yearSet.add(parsed.year);
    }
  }

  return Array.from(yearSet).sort((a, b) => b - a);
}

/**
 * Aggregates all transactions for a given year across every month (Jan–Dec),
 * summing each tag/golongan's monthly totals into 1-year totals.
 */
export function groupTransactionsByYear(
  transactions: TransaksiRecord[],
  options: {
    year: number;
    labList?: LABRecord[];
    rabList?: RABRecord[];
    typeFilter?: 'all' | 'masuk' | 'keluar';
    searchQuery?: string;
  }
): AnnualRekapResult {
  const targetYear = Math.trunc(options.year);
  const typeFilter = options.typeFilter || 'all';
  const search = String(options.searchQuery || '').trim().toLowerCase();

  const labMap = new Map<string, LABRecord>();
  for (const lab of options.labList || []) {
    if (lab?.id) labMap.set(lab.id, lab);
  }

  // Sum RAB item budgets across all RABs matching targetYear
  const annualRabItemMap = new Map<string, { label: string; jumlah: number }>();
  for (const rab of options.rabList || []) {
    if (Math.trunc(Number(rab?.tahun) || 0) !== targetYear) continue;
    if (!Array.isArray(rab.items)) continue;
    for (const item of rab.items) {
      const label = String(item?.rincian || '').trim();
      if (!label) continue;
      const key = label.toLowerCase();
      const amount = Math.round(Number(item?.jumlah) || 0);
      const prev = annualRabItemMap.get(key);
      if (prev) {
        prev.jumlah += amount;
      } else {
        annualRabItemMap.set(key, { label, jumlah: amount });
      }
    }
  }

  type GroupAccumulator = {
    tagKey: string;
    tagLabel: string;
    isUntagged: boolean;
    isAutoIncome: boolean;
    count: number;
    totalMasuk: number;
    totalKeluar: number;
    totalActivity: number;
    annualRabAnggaran: number | null;
    monthMap: Map<number, AnnualMonthBreakdown>;
  };

  const groupMap = new Map<string, GroupAccumulator>();
  const globalMonthMap = new Map<number, AnnualMonthTotal>();
  let grandTotalMasuk = 0;
  let grandTotalKeluar = 0;
  let totalTransactions = 0;

  for (const trx of transactions || []) {
    const period = resolveTransactionYearAndMonth(trx, labMap);
    if (!period || period.year !== targetYear) continue;

    const masuk = Math.round(Number(trx.masuk) || 0);
    const keluar = Math.round(Number(trx.keluar) || 0);

    if (typeFilter === 'masuk' && masuk <= 0) continue;
    if (typeFilter === 'keluar' && keluar <= 0) continue;

    if (search) {
      const effectiveTag = getEffectiveRekapTagLabel(trx).toLowerCase();
      const ket = String(trx.keterangan || '').toLowerCase();
      const monthNameLower = period.monthName.toLowerCase();
      if (
        !effectiveTag.includes(search) &&
        !ket.includes(search) &&
        !monthNameLower.includes(search)
      ) {
        continue;
      }
    }

    const isAutoIncome = masuk > 0 && keluar <= 0;
    const rawTag = String(trx.tag || '').trim();
    const isUntagged = !isAutoIncome && rawTag.length === 0;
    const normalizedKey = isAutoIncome
      ? '__anggaran__'
      : isUntagged
      ? '__untagged__'
      : rawTag.toLowerCase();
    const matchedRab =
      !isAutoIncome && !isUntagged ? annualRabItemMap.get(normalizedKey) : undefined;
    const displayLabel = isAutoIncome
      ? AUTO_INCOME_TAG_LABEL
      : isUntagged
      ? NO_TAG_LABEL
      : matchedRab?.label || rawTag;

    totalTransactions += 1;
    grandTotalMasuk += masuk;
    grandTotalKeluar += keluar;

    const existingGlobalMonth = globalMonthMap.get(period.monthIdx);
    if (existingGlobalMonth) {
      existingGlobalMonth.count += 1;
      existingGlobalMonth.totalMasuk += masuk;
      existingGlobalMonth.totalKeluar += keluar;
    } else {
      globalMonthMap.set(period.monthIdx, {
        monthIndex: period.monthIdx,
        monthName: period.monthName,
        count: 1,
        totalMasuk: masuk,
        totalKeluar: keluar,
      });
    }

    let groupAcc = groupMap.get(normalizedKey);
    if (!groupAcc) {
      groupAcc = {
        tagKey: normalizedKey,
        tagLabel: displayLabel,
        isUntagged,
        isAutoIncome,
        count: 0,
        totalMasuk: 0,
        totalKeluar: 0,
        totalActivity: 0,
        annualRabAnggaran: matchedRab ? matchedRab.jumlah : null,
        monthMap: new Map<number, AnnualMonthBreakdown>(),
      };
      groupMap.set(normalizedKey, groupAcc);
    }

    groupAcc.count += 1;
    groupAcc.totalMasuk += masuk;
    groupAcc.totalKeluar += keluar;
    groupAcc.totalActivity += masuk + keluar;

    const existingMonth = groupAcc.monthMap.get(period.monthIdx);
    if (existingMonth) {
      existingMonth.count += 1;
      existingMonth.totalMasuk += masuk;
      existingMonth.totalKeluar += keluar;
      existingMonth.transactions.push(trx);
    } else {
      groupAcc.monthMap.set(period.monthIdx, {
        monthIndex: period.monthIdx,
        monthName: period.monthName,
        count: 1,
        totalMasuk: masuk,
        totalKeluar: keluar,
        transactions: [trx],
      });
    }
  }

  const groups: AnnualTagRekapGroup[] = Array.from(groupMap.values()).map((acc) => {
    const monthlyBreakdown = Array.from(acc.monthMap.values())
      .sort((a, b) => a.monthIndex - b.monthIndex)
      .map((m) => ({
        ...m,
        transactions: [...m.transactions].sort((a, b) => {
          const dateCmp = String(b.tanggal || '').localeCompare(String(a.tanggal || ''));
          if (dateCmp !== 0) return dateCmp;
          return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
        }),
      }));

    return {
      tagKey: acc.tagKey,
      tagLabel: acc.tagLabel,
      isUntagged: acc.isUntagged,
      isAutoIncome: acc.isAutoIncome,
      count: acc.count,
      activeMonthCount: monthlyBreakdown.length,
      totalMasuk: acc.totalMasuk,
      totalKeluar: acc.totalKeluar,
      totalActivity: acc.totalActivity,
      annualRabAnggaran: acc.annualRabAnggaran,
      monthlyBreakdown,
    };
  });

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

  const monthlyTotals = Array.from(globalMonthMap.values()).sort(
    (a, b) => a.monthIndex - b.monthIndex
  );

  return {
    year: targetYear,
    groups,
    monthlyTotals,
    totalTransactions,
    activeMonthCount: monthlyTotals.length,
    grandTotalMasuk,
    grandTotalKeluar,
    grandTotalActivity: grandTotalMasuk + grandTotalKeluar,
  };
}
