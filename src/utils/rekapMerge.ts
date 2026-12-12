import { LABRecord, RekapMergeGroup, TransaksiRecord } from '../types';
import { BULAN_NAMES } from './formatters';

export interface RekapRow {
  no: number;
  id: string;
  isMerged: boolean;
  mergeGroupId?: string;
  tanggalSort: string;
  tanggalRaw: string;
  tanggalDisplay: string;
  keterangan: string;
  masuk: number;
  keluar: number;
  runningSaldo: number;
  sourceTransactions: TransaksiRecord[];
}

export interface LabMonthDateOption {
  value: string; // YYYY-MM-DD
  label: string; // e.g. "15 November 2026"
  day: number;
  monthNumber: number; // 1..12
  monthName: string;
}

export interface LabMonthDateInfo {
  year: number;
  periodLabel: string;
  isSingleMonth: boolean;
  minDate: string;
  maxDate: string;
  options: LabMonthDateOption[];
}

function resolveBulanIndex(name: string): number {
  const clean = String(name || '').trim().toLowerCase();
  return BULAN_NAMES.findIndex((b) => b.toLowerCase() === clean);
}

/**
 * Generates selectable ISO dates strictly constrained to the LAB's month & year.
 * Handles single month names (e.g. "November", 2026) and ranges (e.g. "Januari - Maret", 2026).
 */
export function getLabMonthDateOptions(
  bulan: string,
  tahun: number | string
): LabMonthDateInfo {
  const parsedYear = Number(tahun);
  const year =
    Number.isFinite(parsedYear) && parsedYear >= 1900 && parsedYear <= 2200
      ? Math.trunc(parsedYear)
      : new Date().getFullYear();

  const rawBulan = String(bulan || '').trim();
  const singleIdx = resolveBulanIndex(rawBulan);

  let monthIndices: number[] = [];
  let isSingleMonth = false;

  if (singleIdx >= 0) {
    monthIndices = [singleIdx];
    isSingleMonth = true;
  } else {
    const rangeParts = rawBulan
      .split(/\s*(?:-|–|—|s\.d\.?|sd|sampai)\s*/i)
      .map((p) => p.trim())
      .filter(Boolean);

    if (rangeParts.length === 2) {
      const startIdx = resolveBulanIndex(rangeParts[0]);
      const endIdx = resolveBulanIndex(rangeParts[1]);
      if (startIdx >= 0 && endIdx >= startIdx) {
        for (let m = startIdx; m <= endIdx; m++) {
          monthIndices.push(m);
        }
      }
    }
  }

  if (monthIndices.length === 0) {
    return {
      year,
      periodLabel: rawBulan ? `${rawBulan} ${year}` : String(year),
      isSingleMonth: false,
      minDate: `${year}-01-01`,
      maxDate: `${year}-12-31`,
      options: [],
    };
  }

  const options: LabMonthDateOption[] = [];
  monthIndices.forEach((mIdx) => {
    const monthNumber = mIdx + 1;
    const monthName = BULAN_NAMES[mIdx];
    const paddedMonth = String(monthNumber).padStart(2, '0');
    const daysInMonth = new Date(year, monthNumber, 0).getDate();

    for (let day = 1; day <= daysInMonth; day++) {
      const paddedDay = String(day).padStart(2, '0');
      options.push({
        value: `${year}-${paddedMonth}-${paddedDay}`,
        label: `${day} ${monthName} ${year}`,
        day,
        monthNumber,
        monthName,
      });
    }
  });

  return {
    year,
    periodLabel: isSingleMonth
      ? `${BULAN_NAMES[monthIndices[0]]} ${year}`
      : `${rawBulan} ${year}`,
    isSingleMonth,
    minDate: options[0].value,
    maxDate: options[options.length - 1].value,
    options,
  };
}

export interface LabCalendarCell {
  day: number | null;
  isoDate: string | null;
}

export interface LabCalendarMonth {
  year: number;
  monthNumber: number;
  monthName: string;
  label: string;
  weeks: LabCalendarCell[][];
}

/**
 * Builds 7-column (Min..Sab) calendar grids strictly for the LAB's month(s) and year.
 */
export function buildLabCalendarMonths(
  bulan: string,
  tahun: number | string
): LabCalendarMonth[] {
  const info = getLabMonthDateOptions(bulan, tahun);
  if (info.options.length === 0) return [];

  const byMonth = new Map<number, LabMonthDateOption[]>();
  info.options.forEach((opt) => {
    const list = byMonth.get(opt.monthNumber) || [];
    list.push(opt);
    byMonth.set(opt.monthNumber, list);
  });

  const months: LabCalendarMonth[] = [];
  byMonth.forEach((opts, monthNumber) => {
    const firstWeekday = new Date(info.year, monthNumber - 1, 1).getDay(); // 0=Sun..6=Sat
    const cells: LabCalendarCell[] = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null, isoDate: null });
    }
    opts.forEach((opt) => {
      cells.push({ day: opt.day, isoDate: opt.value });
    });
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, isoDate: null });
    }

    const weeks: LabCalendarCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push(cells.slice(i, i + 7));
    }

    const monthName = opts[0].monthName;
    months.push({
      year: info.year,
      monthNumber,
      monthName,
      label: `${monthName} ${info.year}`,
      weeks,
    });
  });

  return months;
}

/**
 * Validates that an optional merge override date belongs to the target LAB's month & year.
 * Empty values are allowed because Tanggal Tampil is optional.
 */
export function isDateInLabPeriod(
  isoDate: string,
  bulan: string,
  tahun: number | string
): boolean {
  const trimmed = String(isoDate || '').trim();
  if (!trimmed) return true;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;

  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return false;
  }

  const info = getLabMonthDateOptions(bulan, tahun);
  if (info.options.length > 0) {
    return info.options.some((opt) => opt.value === trimmed);
  }
  return trimmed >= info.minDate && trimmed <= info.maxDate;
}

export function normalizeKeteranganKey(text: string): string {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function formatSingleIsoDate(iso: string): string {
  const parts = String(iso || '').split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return iso || '-';
}

export function formatCompactDateDisplay(dates: string[], overrideDate?: string): string {
  if (overrideDate && overrideDate.trim()) {
    return formatSingleIsoDate(overrideDate.trim());
  }

  const validSorted = [...new Set((dates || []).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );
  if (validSorted.length === 0) return '-';
  if (validSorted.length === 1) return formatSingleIsoDate(validSorted[0]);

  const first = validSorted[0];
  const last = validSorted[validSorted.length - 1];
  const p1 = first.split('-');
  const p2 = last.split('-');

  if (p1.length === 3 && p2.length === 3) {
    const [y1, m1, d1] = p1;
    const [y2, m2, d2] = p2;
    if (y1 === y2 && m1 === m2) {
      return `${d1}-${d2}/${m1}/${y1.slice(-2)}`;
    }
    if (y1 === y2) {
      return `${d1}/${m1}-${d2}/${m2}/${y1.slice(-2)}`;
    }
    return `${d1}/${m1}/${y1.slice(-2)}-${d2}/${m2}/${y2.slice(-2)}`;
  }

  return `${formatSingleIsoDate(first)} - ${formatSingleIsoDate(last)}`;
}

/**
 * Combines detailed transactions according to non-destructive RekapMergeGroup definitions
 * without altering the underlying TransaksiRecord list.
 * Guarantees mathematical invariance: sum(masuk), sum(keluar), and final runningSaldo
 * match the unmerged transaction list 100%.
 */
export function buildMergedRekapRows(
  transactions: TransaksiRecord[],
  mergeGroups: RekapMergeGroup[] = [],
  saldoAwal: number = 0
): RekapRow[] {
  const sortedTrx = [...(transactions || [])].sort((a, b) =>
    (a.tanggal || '').localeCompare(b.tanggal || '')
  );

  const trxById = new Map<string, TransaksiRecord>();
  sortedTrx.forEach((t) => {
    if (t.id) trxById.set(t.id, t);
  });

  const assignedTrxIds = new Set<string>();
  const rawRows: Array<Omit<RekapRow, 'no' | 'runningSaldo'>> = [];

  // 1. Build merged group rows (deduplicating any overlapping IDs safely)
  (mergeGroups || []).forEach((group) => {
    if (!group || !Array.isArray(group.transaksiIds)) return;

    const members: TransaksiRecord[] = [];
    group.transaksiIds.forEach((id) => {
      if (assignedTrxIds.has(id)) return;
      const trx = trxById.get(id);
      if (trx) {
        assignedTrxIds.add(id);
        members.push(trx);
      }
    });

    if (members.length === 0) return;

    members.sort((a, b) => (a.tanggal || '').localeCompare(b.tanggal || ''));

    const totalMasuk = members.reduce((sum, t) => sum + (Number(t.masuk) || 0), 0);
    const totalKeluar = members.reduce((sum, t) => sum + (Number(t.keluar) || 0), 0);
    const earliestDate = members[0].tanggal || '';
    const latestDate = members[members.length - 1].tanggal || earliestDate;
    const tanggalSort = (group.tanggal || '').trim() || earliestDate;

    rawRows.push({
      id: group.id,
      isMerged: members.length > 1,
      mergeGroupId: group.id,
      tanggalSort,
      tanggalRaw: (group.tanggal || '').trim() || latestDate,
      tanggalDisplay: formatCompactDateDisplay(
        members.map((m) => m.tanggal),
        group.tanggal
      ),
      keterangan: (group.keterangan || '').trim() || members[0].keterangan || '-',
      masuk: totalMasuk,
      keluar: totalKeluar,
      sourceTransactions: members,
    });
  });

  // 2. Append remaining ungrouped transactions individually
  sortedTrx.forEach((trx) => {
    if (trx.id && assignedTrxIds.has(trx.id)) return;
    rawRows.push({
      id: trx.id || `single-${Math.random().toString(36).slice(2, 8)}`,
      isMerged: false,
      tanggalSort: trx.tanggal || '',
      tanggalRaw: trx.tanggal || '',
      tanggalDisplay: formatCompactDateDisplay([trx.tanggal]),
      keterangan: trx.keterangan || '-',
      masuk: Number(trx.masuk) || 0,
      keluar: Number(trx.keluar) || 0,
      sourceTransactions: [trx],
    });
  });

  // 3. Sort chronologically and compute sequential No. + runningSaldo
  rawRows.sort((a, b) => a.tanggalSort.localeCompare(b.tanggalSort));

  let runningSaldo = Number(saldoAwal) || 0;
  return rawRows.map((row, idx) => {
    runningSaldo += row.masuk - row.keluar;
    return {
      ...row,
      no: idx + 1,
      runningSaldo,
    };
  });
}

/**
 * Automatically detects ungrouped transactions with identical normalized descriptions
 * and same cash direction (masuk vs keluar) so the user can merge duplicates in 1 click.
 */
export function suggestDuplicateMergeGroups(
  transactions: TransaksiRecord[],
  existingGroups: RekapMergeGroup[] = []
): RekapMergeGroup[] {
  const alreadyGroupedIds = new Set<string>();
  (existingGroups || []).forEach((g) => {
    (g.transaksiIds || []).forEach((id) => alreadyGroupedIds.add(id));
  });

  const sortedTrx = [...(transactions || [])].sort((a, b) =>
    (a.tanggal || '').localeCompare(b.tanggal || '')
  );

  const buckets = new Map<string, TransaksiRecord[]>();

  sortedTrx.forEach((trx) => {
    if (!trx.id || alreadyGroupedIds.has(trx.id)) return;
    const normKet = normalizeKeteranganKey(trx.keterangan);
    if (!normKet) return;

    const masuk = Number(trx.masuk) || 0;
    const keluar = Number(trx.keluar) || 0;
    const dir = masuk > 0 && keluar === 0 ? 'masuk' : keluar > 0 && masuk === 0 ? 'keluar' : 'mixed';
    const bucketKey = `${dir}::${normKet}`;

    const list = buckets.get(bucketKey) || [];
    list.push(trx);
    buckets.set(bucketKey, list);
  });

  const newGroups: RekapMergeGroup[] = [];
  let seq = 1;

  buckets.forEach((members) => {
    if (members.length < 2) return;
    const baseLabel = (members[0].keterangan || '').trim();
    newGroups.push({
      id: `grp-${Date.now()}-${seq++}`,
      keterangan: `${baseLabel} (${members.length}x)`,
      transaksiIds: members.map((m) => m.id),
    });
  });

  return newGroups;
}

export interface TagMergeCandidate {
  bucketKey: string;
  tagKey: string;
  tagLabel: string;
  direction: 'masuk' | 'keluar' | 'mixed';
  isAutoIncome: boolean;
  members: TransaksiRecord[];
  totalMasuk: number;
  totalKeluar: number;
  suggestedKeterangan: string;
}

export function resolveMergeTagBucket(trx: TransaksiRecord): {
  tagKey: string;
  tagLabel: string;
  isAutoIncome: boolean;
} | null {
  const rawTag = String(trx.tag || '').trim();
  if (rawTag.length > 0) {
    return {
      tagKey: rawTag.toLowerCase(),
      tagLabel: rawTag,
      isAutoIncome: false,
    };
  }

  const masuk = Math.round(Number(trx.masuk) || 0);
  const keluar = Math.round(Number(trx.keluar) || 0);
  if (masuk > 0 && keluar <= 0) {
    return {
      tagKey: 'anggaran',
      tagLabel: 'Anggaran',
      isAutoIncome: true,
    };
  }

  return null;
}

/**
 * Finds ungrouped transaction clusters sharing the same Tag/Golongan (and cash direction)
 * with at least 2 transactions so the user can merge by Tag/Golongan in 1 click.
 * Untagged expenses are excluded to avoid blindly merging unrelated expenses.
 */
export function getTagMergeCandidates(
  transactions: TransaksiRecord[],
  existingGroups: RekapMergeGroup[] = []
): TagMergeCandidate[] {
  const alreadyGroupedIds = new Set<string>();
  (existingGroups || []).forEach((g) => {
    (g.transaksiIds || []).forEach((id) => alreadyGroupedIds.add(id));
  });

  const sortedTrx = [...(transactions || [])].sort((a, b) =>
    (a.tanggal || '').localeCompare(b.tanggal || '')
  );

  const buckets = new Map<
    string,
    {
      tagKey: string;
      tagLabel: string;
      direction: 'masuk' | 'keluar' | 'mixed';
      isAutoIncome: boolean;
      members: TransaksiRecord[];
    }
  >();

  sortedTrx.forEach((trx) => {
    if (!trx.id || alreadyGroupedIds.has(trx.id)) return;
    const tagBucket = resolveMergeTagBucket(trx);
    if (!tagBucket) return;

    const masuk = Number(trx.masuk) || 0;
    const keluar = Number(trx.keluar) || 0;
    const direction: 'masuk' | 'keluar' | 'mixed' =
      masuk > 0 && keluar === 0 ? 'masuk' : keluar > 0 && masuk === 0 ? 'keluar' : 'mixed';
    const bucketKey = `${direction}::${tagBucket.tagKey}`;

    const existing = buckets.get(bucketKey);
    if (existing) {
      existing.members.push(trx);
    } else {
      buckets.set(bucketKey, {
        tagKey: tagBucket.tagKey,
        tagLabel: tagBucket.tagLabel,
        direction,
        isAutoIncome: tagBucket.isAutoIncome,
        members: [trx],
      });
    }
  });

  const candidates: TagMergeCandidate[] = [];
  buckets.forEach((entry, bucketKey) => {
    if (entry.members.length < 2) return;
    const totalMasuk = entry.members.reduce((sum, t) => sum + (Number(t.masuk) || 0), 0);
    const totalKeluar = entry.members.reduce((sum, t) => sum + (Number(t.keluar) || 0), 0);
    candidates.push({
      bucketKey,
      tagKey: entry.tagKey,
      tagLabel: entry.tagLabel,
      direction: entry.direction,
      isAutoIncome: entry.isAutoIncome,
      members: entry.members,
      totalMasuk,
      totalKeluar,
      suggestedKeterangan: `${entry.tagLabel} (${entry.members.length}x)`,
    });
  });

  candidates.sort((a, b) => {
    const activityA = a.totalKeluar + a.totalMasuk;
    const activityB = b.totalKeluar + b.totalMasuk;
    if (activityB !== activityA) return activityB - activityA;
    return a.tagLabel.localeCompare(b.tagLabel, 'id');
  });

  return candidates;
}

/**
 * Generates RekapMergeGroup entries grouped by Tag/Golongan (optionally restricted to specific bucketKeys).
 */
export function suggestTagMergeGroups(
  transactions: TransaksiRecord[],
  existingGroups: RekapMergeGroup[] = [],
  targetBucketKeys?: string[]
): RekapMergeGroup[] {
  const candidates = getTagMergeCandidates(transactions, existingGroups);
  const targetSet =
    Array.isArray(targetBucketKeys) && targetBucketKeys.length > 0
      ? new Set(targetBucketKeys)
      : null;

  const filtered = targetSet
    ? candidates.filter((c) => targetSet.has(c.bucketKey))
    : candidates;

  const baseTs = Date.now();
  return filtered.map((candidate, idx) => ({
    id: `grp-tag-${baseTs}-${idx + 1}-${Math.random().toString(36).slice(2, 5)}`,
    keterangan: candidate.suggestedKeterangan,
    transaksiIds: candidate.members.map((m) => m.id),
  }));
}

/**
 * Lists unique Tag/Golongan labels present on ungrouped transactions for quick filtering.
 */
export function getAvailableUngroupedTagLabels(transactions: TransaksiRecord[]): string[] {
  const seen = new Map<string, string>();
  (transactions || []).forEach((trx) => {
    const bucket = resolveMergeTagBucket(trx);
    if (!bucket) return;
    if (!seen.has(bucket.tagKey)) {
      seen.set(bucket.tagKey, bucket.tagLabel);
    }
  });
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'id'));
}

export interface MergeGroupColor {
  name: string;
  hex: string;
  dotClass: string;
  ringClass: string;
  textClass: string;
  softBgClass: string;
}

export const MERGE_GROUP_COLORS: MergeGroupColor[] = [
  {
    name: 'Merah',
    hex: '#ef4444',
    dotClass: 'bg-red-500',
    ringClass: 'ring-red-200',
    textClass: 'text-red-700',
    softBgClass: 'bg-red-50/45 hover:bg-red-50/75',
  },
  {
    name: 'Biru',
    hex: '#3b82f6',
    dotClass: 'bg-blue-500',
    ringClass: 'ring-blue-200',
    textClass: 'text-blue-700',
    softBgClass: 'bg-blue-50/45 hover:bg-blue-50/75',
  },
  {
    name: 'Ungu',
    hex: '#8b5cf6',
    dotClass: 'bg-violet-500',
    ringClass: 'ring-violet-200',
    textClass: 'text-violet-700',
    softBgClass: 'bg-violet-50/45 hover:bg-violet-50/75',
  },
  {
    name: 'Oranye',
    hex: '#f59e0b',
    dotClass: 'bg-amber-500',
    ringClass: 'ring-amber-200',
    textClass: 'text-amber-800',
    softBgClass: 'bg-amber-50/50 hover:bg-amber-50/80',
  },
  {
    name: 'Pink',
    hex: '#ec4899',
    dotClass: 'bg-pink-500',
    ringClass: 'ring-pink-200',
    textClass: 'text-pink-700',
    softBgClass: 'bg-pink-50/45 hover:bg-pink-50/75',
  },
  {
    name: 'Biru Muda',
    hex: '#06b6d4',
    dotClass: 'bg-cyan-500',
    ringClass: 'ring-cyan-200',
    textClass: 'text-cyan-800',
    softBgClass: 'bg-cyan-50/45 hover:bg-cyan-50/75',
  },
  {
    name: 'Indigo',
    hex: '#6366f1',
    dotClass: 'bg-indigo-500',
    ringClass: 'ring-indigo-200',
    textClass: 'text-indigo-700',
    softBgClass: 'bg-indigo-50/45 hover:bg-indigo-50/75',
  },
  {
    name: 'Teal',
    hex: '#14b8a6',
    dotClass: 'bg-teal-500',
    ringClass: 'ring-teal-200',
    textClass: 'text-teal-800',
    softBgClass: 'bg-teal-50/45 hover:bg-teal-50/75',
  },
];

export interface RiwayatMergeBadgeInfo {
  groupKey: string;
  groupId: string;
  groupLabel: string;
  memberCount: number;
  positionInGroup: number;
  visibleCount: number;
  color: MergeGroupColor;
}

export interface RiwayatTransaksiItem {
  trx: TransaksiRecord;
  mergeInfo: RiwayatMergeBadgeInfo | null;
}

/**
 * Orders and decorates filtered transactions for Menu Riwayat -> Transaksi:
 * - Transactions belonging to the same RekapMergeGroup share a distinct color dot (starting with Red).
 * - Merged siblings are brought consecutively next to each other at the first-seen position,
 *   sorted chronologically ascending by date (e.g. tanggal 02 on top, tanggal 28 directly below).
 */
export function groupAndDecorateRiwayatTransactions(
  filteredTransactions: TransaksiRecord[],
  labs: LABRecord[],
  allTransactions?: TransaksiRecord[]
): RiwayatTransaksiItem[] {
  const filtered = filteredTransactions || [];
  if (filtered.length === 0) return [];

  const universe = allTransactions || filtered;
  const trxIdsByLab = new Map<string, Set<string>>();
  universe.forEach((t) => {
    if (!t.idLAB || !t.id) return;
    let set = trxIdsByLab.get(t.idLAB);
    if (!set) {
      set = new Set<string>();
      trxIdsByLab.set(t.idLAB, set);
    }
    set.add(t.id);
  });

  interface GroupMeta {
    groupKey: string;
    groupId: string;
    groupLabel: string;
    memberCount: number;
    color: MergeGroupColor;
  }

  const groupMetaByTrxKey = new Map<string, GroupMeta>();
  let colorCounter = 0;

  (labs || []).forEach((lab) => {
    const labGroups = Array.isArray(lab.rekapMergeGroups) ? lab.rekapMergeGroups : [];
    const labTrxSet = trxIdsByLab.get(lab.id) || new Set<string>();

    labGroups.forEach((group) => {
      if (!group || !Array.isArray(group.transaksiIds)) return;
      const validIds = [...new Set(group.transaksiIds)].filter((id) => labTrxSet.has(id));
      if (validIds.length < 2) return;

      const groupKey = `${lab.id}::${group.id}`;
      const color = MERGE_GROUP_COLORS[colorCounter % MERGE_GROUP_COLORS.length];
      colorCounter++;

      const meta: GroupMeta = {
        groupKey,
        groupId: group.id,
        groupLabel: (group.keterangan || '').trim() || `Gabungan (${validIds.length}x)`,
        memberCount: validIds.length,
        color,
      };

      validIds.forEach((id) => {
        const trxLookupKey = `${lab.id}::${id}`;
        if (!groupMetaByTrxKey.has(trxLookupKey)) {
          groupMetaByTrxKey.set(trxLookupKey, meta);
        }
      });
    });
  });

  if (groupMetaByTrxKey.size === 0) {
    return filtered.map((trx) => ({ trx, mergeInfo: null }));
  }

  // Bucket visible transactions by groupKey and sort each cluster chronologically (earlier date on top)
  const visibleClusterByGroup = new Map<string, TransaksiRecord[]>();
  filtered.forEach((trx) => {
    const meta = groupMetaByTrxKey.get(`${trx.idLAB}::${trx.id}`);
    if (!meta) return;
    const list = visibleClusterByGroup.get(meta.groupKey) || [];
    list.push(trx);
    visibleClusterByGroup.set(meta.groupKey, list);
  });

  visibleClusterByGroup.forEach((list) => {
    list.sort((a, b) => (a.tanggal || '').localeCompare(b.tanggal || ''));
  });

  const emittedGroups = new Set<string>();
  const result: RiwayatTransaksiItem[] = [];

  filtered.forEach((trx) => {
    const meta = groupMetaByTrxKey.get(`${trx.idLAB}::${trx.id}`);
    if (!meta) {
      result.push({ trx, mergeInfo: null });
      return;
    }

    if (emittedGroups.has(meta.groupKey)) {
      return;
    }
    emittedGroups.add(meta.groupKey);

    const members = visibleClusterByGroup.get(meta.groupKey) || [trx];
    members.forEach((member, idx) => {
      result.push({
        trx: member,
        mergeInfo: {
          groupKey: meta.groupKey,
          groupId: meta.groupId,
          groupLabel: meta.groupLabel,
          memberCount: meta.memberCount,
          positionInGroup: idx,
          visibleCount: members.length,
          color: meta.color,
        },
      });
    });
  });

  return result;
}

