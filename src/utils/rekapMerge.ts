import { RekapMergeGroup, TransaksiRecord } from '../types';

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
