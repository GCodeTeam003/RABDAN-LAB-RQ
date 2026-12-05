import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMergedRekapRows,
  suggestDuplicateMergeGroups,
  formatCompactDateDisplay,
  getLabMonthDateOptions,
  buildLabCalendarMonths,
  isDateInLabPeriod,
  groupAndDecorateRiwayatTransactions,
  MERGE_GROUP_COLORS,
} from './rekapMerge';
import { LABRecord, RekapMergeGroup, TransaksiRecord } from '../types';

const sampleTrx: TransaksiRecord[] = [
  { id: 't1', idLAB: 'lab1', tanggal: '2026-11-02', keterangan: 'Uang masuk', masuk: 9453000, keluar: 0 },
  { id: 't2', idLAB: 'lab1', tanggal: '2026-11-02', keterangan: 'Belanja Dapur', masuk: 0, keluar: 1000000 },
  { id: 't3', idLAB: 'lab1', tanggal: '2026-11-02', keterangan: 'Konsumsi kajian malam senin', masuk: 0, keluar: 108000 },
  { id: 't4', idLAB: 'lab1', tanggal: '2026-11-09', keterangan: 'Belanja Dapur', masuk: 0, keluar: 1000000 },
  { id: 't5', idLAB: 'lab1', tanggal: '2026-11-15', keterangan: 'Konsumsi kajian Malam Senin', masuk: 0, keluar: 120000 },
  { id: 't6', idLAB: 'lab1', tanggal: '2026-11-28', keterangan: 'Uang Masuk', masuk: 2500000, keluar: 0 },
  { id: 't7', idLAB: 'lab1', tanggal: '2026-11-28', keterangan: 'Belanja Dapur', masuk: 0, keluar: 1000000 },
];

test('formatCompactDateDisplay formats single date, same-month range, and override date', () => {
  assert.equal(formatCompactDateDisplay(['2026-11-02']), '02/11/2026');
  assert.equal(formatCompactDateDisplay(['2026-11-02', '2026-11-28']), '02-28/11/26');
  assert.equal(formatCompactDateDisplay(['2026-11-02', '2026-12-05']), '02/11-05/12/26');
  assert.equal(formatCompactDateDisplay(['2026-11-02', '2026-11-28'], '2026-11-30'), '30/11/2026');
});

test('suggestDuplicateMergeGroups detects case-insensitive duplicate descriptions without mutating transactions', () => {
  const groups = suggestDuplicateMergeGroups(sampleTrx);
  assert.equal(groups.length, 3);

  const labels = groups.map((g) => g.keterangan);
  assert.ok(labels.some((l) => l === 'Uang masuk (2x)'));
  assert.ok(labels.some((l) => l === 'Belanja Dapur (3x)'));
  assert.ok(labels.some((l) => l === 'Konsumsi kajian malam senin (2x)'));
});

test('buildMergedRekapRows reduces row count while preserving exact Masuk, Keluar, and Saldo Akhir', () => {
  const groups: RekapMergeGroup[] = suggestDuplicateMergeGroups(sampleTrx);
  const saldoAwal = 500000;

  const unmerged = buildMergedRekapRows(sampleTrx, [], saldoAwal);
  const merged = buildMergedRekapRows(sampleTrx, groups, saldoAwal);

  assert.equal(unmerged.length, 7);
  assert.equal(merged.length, 3);

  const sumMasukUnmerged = unmerged.reduce((s, r) => s + r.masuk, 0);
  const sumKeluarUnmerged = unmerged.reduce((s, r) => s + r.keluar, 0);
  const sumMasukMerged = merged.reduce((s, r) => s + r.masuk, 0);
  const sumKeluarMerged = merged.reduce((s, r) => s + r.keluar, 0);

  assert.equal(sumMasukMerged, sumMasukUnmerged);
  assert.equal(sumKeluarMerged, sumKeluarUnmerged);
  assert.equal(
    merged[merged.length - 1].runningSaldo,
    unmerged[unmerged.length - 1].runningSaldo
  );

  // Verify sequential numbering 1..3 and sourceTransactions remain intact
  assert.deepEqual(merged.map((r) => r.no), [1, 2, 3]);
  const dapurRow = merged.find((r) => r.keterangan.includes('Belanja Dapur'));
  assert.ok(dapurRow);
  assert.equal(dapurRow.keluar, 3000000);
  assert.equal(dapurRow.sourceTransactions.length, 3);
  assert.equal(dapurRow.tanggalDisplay, '02-28/11/26');
});

test('buildMergedRekapRows deduplicates overlapping IDs and ignores deleted IDs safely', () => {
  const overlappingGroups: RekapMergeGroup[] = [
    { id: 'g1', keterangan: 'Gabung A', transaksiIds: ['t2', 't4', 'missing-id'] },
    { id: 'g2', keterangan: 'Gabung B', transaksiIds: ['t4', 't7'] },
  ];

  const rows = buildMergedRekapRows(sampleTrx, overlappingGroups, 0);
  const totalKeluar = rows.reduce((s, r) => s + r.keluar, 0);
  const expectedKeluar = sampleTrx.reduce((s, t) => s + t.keluar, 0);

  assert.equal(totalKeluar, expectedKeluar);
  const rowA = rows.find((r) => r.id === 'g1');
  const rowB = rows.find((r) => r.id === 'g2');
  assert.equal(rowA?.keluar, 2000000);
  assert.equal(rowB?.keluar, 1000000);
});

test('getLabMonthDateOptions constrains Tanggal Tampil choices strictly to LAB month and year', () => {
  const nov = getLabMonthDateOptions('November', 2026);
  assert.equal(nov.isSingleMonth, true);
  assert.equal(nov.minDate, '2026-11-01');
  assert.equal(nov.maxDate, '2026-11-30');
  assert.equal(nov.options.length, 30);
  assert.equal(nov.options[0].label, '1 November 2026');
  assert.equal(nov.options[29].label, '30 November 2026');

  const febLeap = getLabMonthDateOptions('Februari', 2024);
  assert.equal(febLeap.options.length, 29);
  assert.equal(febLeap.maxDate, '2024-02-29');

  const febNonLeap = getLabMonthDateOptions('Februari', 2026);
  assert.equal(febNonLeap.options.length, 28);
  assert.equal(febNonLeap.maxDate, '2026-02-28');

  const range = getLabMonthDateOptions('Januari - Maret', 2026);
  assert.equal(range.isSingleMonth, false);
  assert.equal(range.minDate, '2026-01-01');
  assert.equal(range.maxDate, '2026-03-31');
  assert.equal(range.options.length, 90);
});

test('buildLabCalendarMonths builds accurate 7-column calendar grids locked to LAB month', () => {
  // Dec 1, 2026 is Tuesday (index 2: Min=0, Sen=1, Sel=2)
  const decCal = buildLabCalendarMonths('Desember', 2026);
  assert.equal(decCal.length, 1);
  assert.equal(decCal[0].label, 'Desember 2026');
  assert.equal(decCal[0].weeks[0].length, 7);
  assert.equal(decCal[0].weeks[0][0].day, null);
  assert.equal(decCal[0].weeks[0][1].day, null);
  assert.equal(decCal[0].weeks[0][2].day, 1);
  assert.equal(decCal[0].weeks[0][2].isoDate, '2026-12-01');

  const rangeCal = buildLabCalendarMonths('Januari - Maret', 2026);
  assert.equal(rangeCal.length, 3);
  assert.deepEqual(
    rangeCal.map((m) => m.monthName),
    ['Januari', 'Februari', 'Maret']
  );
});

test('isDateInLabPeriod validates empty optional dates, accepts in-month dates, and rejects wrong month/year', () => {
  assert.equal(isDateInLabPeriod('', 'November', 2026), true);
  assert.equal(isDateInLabPeriod('2026-11-15', 'November', 2026), true);
  assert.equal(isDateInLabPeriod('2026-12-15', 'November', 2026), false);
  assert.equal(isDateInLabPeriod('2025-11-15', 'November', 2026), false);
  assert.equal(isDateInLabPeriod('2026-11-31', 'November', 2026), false);
});

test('groupAndDecorateRiwayatTransactions places merged transactions adjacently in ascending date order with distinct dot colors', () => {
  // Simulate newest-first order where tanggal 28 appears at index 0 and tanggal 02 appears at index 3
  const newestFirst: TransaksiRecord[] = [
    { id: 't7', idLAB: 'lab1', tanggal: '2026-11-28', keterangan: 'Belanja Dapur', masuk: 0, keluar: 1000000 },
    { id: 't5', idLAB: 'lab1', tanggal: '2026-11-15', keterangan: 'Konsumsi kajian', masuk: 0, keluar: 120000 },
    { id: 't3', idLAB: 'lab1', tanggal: '2026-11-03', keterangan: 'Listrik', masuk: 0, keluar: 400000 },
    { id: 't2', idLAB: 'lab1', tanggal: '2026-11-02', keterangan: 'Belanja Dapur', masuk: 0, keluar: 1000000 },
    { id: 't1', idLAB: 'lab1', tanggal: '2026-11-02', keterangan: 'Konsumsi kajian', masuk: 0, keluar: 108000 },
  ];

  const lab: LABRecord = {
    id: 'lab1',
    nomor: '001/YMU/RQ/XI/2026',
    bulan: 'November',
    tahun: 2026,
    tanggal: '2026-11-30',
    kota: 'Kibang Budi Jaya',
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH',
    saldoAwal: 0,
    totalMasuk: 0,
    totalKeluar: 2628000,
    saldoAkhir: -2628000,
    trxCount: 5,
    hasLink: false,
    rekapMergeGroups: [
      { id: 'g-dapur', keterangan: 'Belanja Dapur (2x)', transaksiIds: ['t2', 't7'] },
      { id: 'g-kajian', keterangan: 'Konsumsi kajian (2x)', transaksiIds: ['t1', 't5'] },
    ],
  };

  const decorated = groupAndDecorateRiwayatTransactions(newestFirst, [lab], newestFirst);
  assert.equal(decorated.length, 5);

  // First cluster (Belanja Dapur): 02 Nov directly on top, 28 Nov directly below, Red dot
  assert.equal(decorated[0].trx.id, 't2');
  assert.equal(decorated[0].trx.tanggal, '2026-11-02');
  assert.equal(decorated[1].trx.id, 't7');
  assert.equal(decorated[1].trx.tanggal, '2026-11-28');
  assert.equal(decorated[0].mergeInfo?.color.name, MERGE_GROUP_COLORS[0].name);
  assert.equal(decorated[0].mergeInfo?.color.name, 'Merah');
  assert.equal(decorated[1].mergeInfo?.color.name, 'Merah');
  assert.equal(decorated[0].mergeInfo?.positionInGroup, 0);
  assert.equal(decorated[1].mergeInfo?.positionInGroup, 1);

  // Second cluster (Konsumsi kajian): 02 Nov on top, 15 Nov directly below, Blue dot
  assert.equal(decorated[2].trx.id, 't1');
  assert.equal(decorated[3].trx.id, 't5');
  assert.equal(decorated[2].mergeInfo?.color.name, 'Biru');
  assert.equal(decorated[3].mergeInfo?.color.name, 'Biru');

  // Unmerged transaction has null mergeInfo
  assert.equal(decorated[4].trx.id, 't3');
  assert.equal(decorated[4].mergeInfo, null);
});
