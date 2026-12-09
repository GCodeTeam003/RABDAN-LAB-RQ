import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getMonthOrderIndex,
  sortRecordsByPeriodDesc,
  getNewestLAB,
  getNewestRAB,
  getTagOptionsFromNewestRAB,
  findMatchingRABForPeriod,
  groupTransactionsByTag,
  getEffectiveRekapTagLabel,
  NO_TAG_LABEL,
  AUTO_INCOME_TAG_LABEL,
} from './rekapTag.ts';
import { LABRecord, RABRecord, TransaksiRecord } from '../types.ts';
import { buildMergedRekapRows } from './rekapMerge.ts';

function makeLAB(overrides: Partial<LABRecord> & { id: string; bulan: string; tahun: number }): LABRecord {
  return {
    nomor: '001/YMU/RQ/I/2026',
    tanggal: '2026-01-01',
    kota: 'Kibang Budi Jaya',
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH FAUZIYAH',
    saldoAwal: 0,
    totalMasuk: 0,
    totalKeluar: 0,
    saldoAkhir: 0,
    trxCount: 0,
    hasLink: true,
    ...overrides,
  };
}

function makeRAB(
  overrides: Partial<RABRecord> & { id: string; bulan: string; tahun: number }
): RABRecord {
  const items = overrides.items || [];
  return {
    nomor: '001/YMU/RQ/I/2026',
    tanggal: '2026-01-01',
    kota: 'Kibang Budi Jaya',
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH FAUZIYAH',
    ketuaYayasan: 'SURYADI',
    total: items.reduce((acc, i) => acc + i.jumlah, 0),
    itemCount: items.length,
    items,
    hasLink: true,
    ...overrides,
  };
}

function makeTrx(
  overrides: Partial<TransaksiRecord> & { id: string; idLAB: string; keterangan: string }
): TransaksiRecord {
  return {
    tanggal: '2026-12-01',
    masuk: 0,
    keluar: 0,
    ...overrides,
  };
}

describe('rekapTag period sorting & newest selection', () => {
  it('resolves Indonesian month names and numeric months reliably', () => {
    assert.equal(getMonthOrderIndex('Januari'), 0);
    assert.equal(getMonthOrderIndex('november'), 10);
    assert.equal(getMonthOrderIndex('Desember'), 11);
    assert.equal(getMonthOrderIndex('02'), 1);
    assert.equal(getMonthOrderIndex(''), -1);
  });

  it('sorts LABs newest-first regardless of array or Firestore ID order', () => {
    const labs: LABRecord[] = [
      makeLAB({ id: 'lab-999', bulan: 'Januari', tahun: 2025, tanggal: '2025-01-31' }),
      makeLAB({ id: 'lab-111', bulan: 'Desember', tahun: 2026, tanggal: '2026-12-01' }),
      makeLAB({ id: 'lab-555', bulan: 'November', tahun: 2026, tanggal: '2026-11-30' }),
      makeLAB({ id: 'lab-222', bulan: 'Februari', tahun: 2026, tanggal: '2026-02-28' }),
    ];

    const sorted = sortRecordsByPeriodDesc(labs);
    assert.deepEqual(
      sorted.map((l) => `${l.bulan} ${l.tahun}`),
      ['Desember 2026', 'November 2026', 'Februari 2026', 'Januari 2025']
    );
    assert.equal(getNewestLAB(labs)?.id, 'lab-111');
    assert.equal(getNewestLAB([]), null);
  });

  it('extracts deduplicated tag options strictly from the newest RAB items', () => {
    const olderRab = makeRAB({
      id: 'rab-old',
      bulan: 'November',
      tahun: 2026,
      items: [
        { id: 'o1', rincian: 'Renovasi Lama', jumlah: 500000 },
      ],
    });
    const newestRab = makeRAB({
      id: 'rab-new',
      bulan: 'Desember',
      tahun: 2026,
      items: [
        { id: 'n1', rincian: 'Belanja Dapur', jumlah: 2500000 },
        { id: 'n2', rincian: 'Listrik', jumlah: 600000 },
        { id: 'n3', rincian: 'Operasional', jumlah: 1000000 },
        { id: 'n4', rincian: ' belanja dapur ', jumlah: 100000 },
        { id: 'n5', rincian: '   ', jumlah: 50000 },
      ],
    });

    assert.equal(getNewestRAB([olderRab, newestRab])?.id, 'rab-new');
    const result = getTagOptionsFromNewestRAB([olderRab, newestRab]);
    assert.equal(result.sourceRab?.id, 'rab-new');
    assert.deepEqual(result.options, ['Belanja Dapur', 'Listrik', 'Operasional']);
  });
});

describe('groupTransactionsByTag', () => {
  const newestRab = makeRAB({
    id: 'rab-dec-2026',
    bulan: 'Desember',
    tahun: 2026,
    items: [
      { id: 'r1', rincian: 'Belanja Dapur', jumlah: 2500000 },
      { id: 'r2', rincian: 'Listrik', jumlah: 500000 },
      { id: 'r3', rincian: 'Operasional', jumlah: 800000 },
    ],
  });

  const transactions: TransaksiRecord[] = [
    makeTrx({
      id: 't1',
      idLAB: 'lab-dec',
      tanggal: '2026-12-02',
      keterangan: 'Beras dan Sayur',
      keluar: 350000,
      tag: 'Belanja Dapur',
    }),
    makeTrx({
      id: 't2',
      idLAB: 'lab-dec',
      tanggal: '2026-12-10',
      keterangan: 'Lauk Pauk',
      keluar: 450000,
      tag: ' belanja dapur ',
    }),
    makeTrx({
      id: 't3',
      idLAB: 'lab-dec',
      tanggal: '2026-12-05',
      keterangan: 'Token Listrik Putra',
      keluar: 200000,
      tag: 'Listrik',
    }),
    makeTrx({
      id: 't4',
      idLAB: 'lab-dec',
      tanggal: '2026-12-08',
      keterangan: 'Token Listrik Putri',
      keluar: 250000,
      tag: 'Listrik',
    }),
    makeTrx({
      id: 't5',
      idLAB: 'lab-dec',
      tanggal: '2026-12-12',
      keterangan: 'ATK dan Fotokopi',
      keluar: 150000,
      tag: 'Operasional',
    }),
    makeTrx({
      id: 't6',
      idLAB: 'lab-dec',
      tanggal: '2026-12-01',
      keterangan: 'Donasi Wali Santri',
      masuk: 3000000,
    }),
    makeTrx({
      id: 't7',
      idLAB: 'lab-dec',
      tanggal: '2026-12-15',
      keterangan: 'Infaq Tambahan',
      masuk: 500000,
      tag: '',
    }),
    makeTrx({
      id: 't8',
      idLAB: 'lab-dec',
      tanggal: '2026-12-16',
      keterangan: 'Biaya Tak Terduga',
      keluar: 100000,
    }),
  ];

  it('automatically groups income as Anggaran and untagged expenses as Tanpa Golongan', () => {
    const summary = groupTransactionsByTag(transactions, {
      rabForComparison: newestRab,
      typeFilter: 'all',
    });

    assert.equal(summary.totalTransactions, 8);
    assert.equal(summary.taggedCount, 7);
    assert.equal(summary.untaggedCount, 1);
    assert.equal(summary.grandTotalKeluar, 1500000);
    assert.equal(summary.grandTotalMasuk, 3500000);

    const anggaran = summary.groups.find((g) => g.tagLabel === AUTO_INCOME_TAG_LABEL);
    assert.ok(anggaran);
    assert.equal(anggaran.isAutoIncome, true);
    assert.equal(anggaran.isUntagged, false);
    assert.equal(anggaran.count, 2);
    assert.equal(anggaran.totalMasuk, 3500000);
    assert.equal(anggaran.totalKeluar, 0);

    const dapur = summary.groups.find((g) => g.tagLabel === 'Belanja Dapur');
    assert.ok(dapur);
    assert.equal(dapur.count, 2);
    assert.equal(dapur.totalKeluar, 800000);
    assert.equal(dapur.rabAnggaran, 2500000);

    const listrik = summary.groups.find((g) => g.tagLabel === 'Listrik');
    assert.ok(listrik);
    assert.equal(listrik.count, 2);
    assert.equal(listrik.totalKeluar, 450000);
    assert.equal(listrik.rabAnggaran, 500000);

    const ops = summary.groups.find((g) => g.tagLabel === 'Operasional');
    assert.ok(ops);
    assert.equal(ops.count, 1);
    assert.equal(ops.totalKeluar, 150000);
    assert.equal(ops.rabAnggaran, 800000);

    const untagged = summary.groups[summary.groups.length - 1];
    assert.equal(untagged.tagLabel, NO_TAG_LABEL);
    assert.equal(untagged.isUntagged, true);
    assert.equal(untagged.totalKeluar, 100000);
    assert.equal(untagged.totalMasuk, 0);

    assert.equal(getEffectiveRekapTagLabel(transactions[5]), 'Anggaran');
    assert.equal(getEffectiveRekapTagLabel(transactions[7]), 'Tanpa Golongan');
  });

  it('filters cleanly by keluar vs masuk', () => {
    const keluarOnly = groupTransactionsByTag(transactions, {
      rabForComparison: newestRab,
      typeFilter: 'keluar',
    });
    assert.equal(keluarOnly.totalTransactions, 6);
    assert.equal(keluarOnly.grandTotalMasuk, 0);
    assert.equal(keluarOnly.grandTotalKeluar, 1500000);
    assert.equal(keluarOnly.groups[0].tagLabel, 'Belanja Dapur');

    const masukOnly = groupTransactionsByTag(transactions, {
      rabForComparison: newestRab,
      typeFilter: 'masuk',
    });
    assert.equal(masukOnly.totalTransactions, 2);
    assert.equal(masukOnly.groups.length, 1);
    assert.equal(masukOnly.groups[0].tagLabel, 'Anggaran');
    assert.equal(masukOnly.groups[0].totalMasuk, 3500000);
  });

  it('matches LAB period to same-month RAB when available and falls back to newest RAB', () => {
    const novRab = makeRAB({ id: 'rab-nov', bulan: 'November', tahun: 2026 });
    const novLab = makeLAB({ id: 'lab-nov', bulan: 'November', tahun: 2026 });
    const octLab = makeLAB({ id: 'lab-oct', bulan: 'Oktober', tahun: 2026 });

    assert.equal(findMatchingRABForPeriod([novRab, newestRab], novLab)?.id, 'rab-nov');
    assert.equal(findMatchingRABForPeriod([novRab, newestRab], octLab)?.id, newestRab.id);
  });

  it('keeps official Rekapitulasi rows completely free of transaction tags', () => {
    const rows = buildMergedRekapRows(transactions, [], 0);
    rows.forEach((row) => {
      assert.equal('tag' in row, false);
      assert.equal(row.keterangan.includes('Belanja Dapur'), false);
    });
  });
});
