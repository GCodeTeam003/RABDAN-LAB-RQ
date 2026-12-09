import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getRomanMonth,
  formatNomorSurat,
  formatRupiah,
  calculateRABTotal,
  calculateLABBalance,
  computeLABRecord,
  formatTanggalIndonesia,
  formatTanggalSurat,
  validateRABItems,
  computeUpdatedRABRecord,
  getLocalTodayISO,
  normalizeISODateInput,
} from './formatters';

test('getRomanMonth converts month names and indices correctly', () => {
  assert.equal(getRomanMonth('Januari'), 'I');
  assert.equal(getRomanMonth('juni'), 'VI');
  assert.equal(getRomanMonth('Agustus'), 'VIII');
  assert.equal(getRomanMonth('November'), 'XI');
  assert.equal(getRomanMonth('Desember'), 'XII');
  assert.equal(getRomanMonth(11), 'XI');
  assert.equal(getRomanMonth(1), 'I');
});

test('formatNomorSurat matches official format: 001/YMU/RQ/XI/2026', () => {
  assert.equal(formatNomorSurat(1, 'November', '2026'), '001/YMU/RQ/XI/2026');
  assert.equal(formatNomorSurat(15, 'Januari', '2025'), '015/YMU/RQ/I/2025');
  assert.equal(formatNomorSurat(102, 'Desember', '2026'), '102/YMU/RQ/XII/2026');
});

test('formatRupiah formats integer values with id-ID locale', () => {
  assert.equal(formatRupiah(1500000), 'Rp 1.500.000');
  assert.equal(formatRupiah(0), 'Rp 0');
  assert.equal(formatRupiah('250000'), 'Rp 250.000');
});

test('calculateRABTotal computes sum of dynamic item rows', () => {
  const items = [
    { jumlah: 500000 },
    { jumlah: 1250000 },
    { jumlah: '750000' },
  ];
  assert.equal(calculateRABTotal(items), 2500000);
  assert.equal(calculateRABTotal([]), 0);
});

test('calculateLABBalance computes saldo akhir correctly', () => {
  const res = calculateLABBalance(1000000, [
    { masuk: 500000, keluar: 0 },
    { masuk: 2000000, keluar: 0 },
    { masuk: 0, keluar: 800000 },
  ]);
  assert.equal(res.saldoAwal, 1000000);
  assert.equal(res.totalMasuk, 2500000);
  assert.equal(res.totalKeluar, 800000);
  assert.equal(res.saldoAkhir, 2700000);
});

test('formatTanggalIndonesia formats ISO date correctly', () => {
  assert.equal(formatTanggalIndonesia('2026-11-03'), '3 November 2026');
  assert.equal(formatTanggalIndonesia('2025-01-15'), '15 Januari 2025');
});

test('computeLABRecord updates totalMasuk, totalKeluar, saldoAkhir, and trxCount accurately', () => {
  const dummyLab = {
    id: 'lab-1',
    nomor: '001/YMU/RQ/XI/2026',
    bulan: 'November',
    tahun: 2026,
    tanggal: '2026-11-01',
    kota: 'Kibang Budi Jaya',
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH FAUZIYAH',
    saldoAwal: 5000000,
    totalMasuk: 0,
    totalKeluar: 0,
    saldoAkhir: 5000000,
    trxCount: 0,
    hasLink: true,
  };

  const trxs = [
    { id: 't1', idLAB: 'lab-1', tanggal: '2026-11-02', keterangan: 'Infaq', masuk: 1500000, keluar: 0 },
    { id: 't2', idLAB: 'lab-1', tanggal: '2026-11-05', keterangan: 'Belanja ATK', masuk: 0, keluar: 500000 },
    { id: 't3', idLAB: 'other-lab', tanggal: '2026-11-06', keterangan: 'Other', masuk: 200000, keluar: 0 },
  ];

  const computed = computeLABRecord(dummyLab, trxs as any);
  assert.equal(computed.totalMasuk, 1500000);
  assert.equal(computed.totalKeluar, 500000);
  assert.equal(computed.saldoAkhir, 6000000);
  assert.equal(computed.trxCount, 2);
});

test('formatTanggalSurat combines city and formatted Indonesian date', () => {
  assert.equal(
    formatTanggalSurat('Kibang Budi Jaya', '2026-11-08'),
    'Kibang Budi Jaya, 8 November 2026'
  );
  assert.equal(
    formatTanggalSurat('Tulang Bawang Barat', '2025-01-01'),
    'Tulang Bawang Barat, 1 Januari 2025'
  );
  assert.equal(formatTanggalSurat('', '2026-11-08'), 'Kibang Budi Jaya, 8 November 2026');
});

test('validateRABItems rejects empty/invalid rows and normalizes valid items', () => {
  const emptyRes = validateRABItems([]);
  assert.equal(emptyRes.ok, false);

  const blankName = validateRABItems([{ id: '1', rincian: '   ', jumlah: 50000 }]);
  assert.equal(blankName.ok, false);

  const zeroAmt = validateRABItems([{ id: '1', rincian: 'ATK', jumlah: 0 }]);
  assert.equal(zeroAmt.ok, false);

  const valid = validateRABItems([
    { id: 'i1', rincian: '  Belanja Dapur  ', jumlah: 4500000 },
    { id: 'i2', rincian: 'Listrik', jumlah: '550000' },
  ]);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.cleanItems.length, 2);
    assert.equal(valid.cleanItems[0].rincian, 'Belanja Dapur');
    assert.equal(valid.cleanItems[1].jumlah, 550000);
  }
});

test('computeUpdatedRABRecord recalculates total and itemCount accurately', () => {
  const original = {
    id: 'rab-1',
    nomor: '001/YMU/RQ/XI/2026',
    bulan: 'November',
    tahun: 2026,
    total: 5000000,
    itemCount: 1,
    items: [{ id: 'i1', rincian: 'Belanja Dapur', jumlah: 5000000 }],
  };
  const nextItems = [
    { id: 'i1', rincian: 'Belanja Dapur', jumlah: 4200000 },
    { id: 'i2', rincian: 'Tagihan Listrik', jumlah: 600000 },
    { id: 'i3', rincian: 'Air Minum', jumlah: 200000 },
  ];
  const updated = computeUpdatedRABRecord(original, nextItems);
  assert.equal(updated.itemCount, 3);
  assert.equal(updated.total, 5000000);
  assert.equal(updated.items.length, 3);

  const updated2 = computeUpdatedRABRecord(original, [
    { id: 'i1', rincian: 'Belanja Dapur', jumlah: 3500000 },
  ]);
  assert.equal(updated2.itemCount, 1);
  assert.equal(updated2.total, 3500000);
});

test('calculateLABBalance and computeLABRecord support negative saldoAwal accurately', () => {
  const res = calculateLABBalance(-961000, [
    { masuk: 1500000, keluar: 0 },
    { masuk: 0, keluar: 200000 },
  ]);
  assert.equal(res.saldoAwal, -961000);
  assert.equal(res.saldoAkhir, 339000);
  assert.equal(formatRupiah(-961000), 'Rp -961.000');

  const computed = computeLABRecord(
    {
      id: 'lab-neg',
      nomor: '002/YMU/RQ/XII/2026',
      bulan: 'Desember',
      tahun: 2026,
      tanggal: '2026-12-01',
      kota: 'Kibang Budi Jaya',
      ketuaRQ: 'AL MUTAQIN',
      bendaharaRQ: 'HAMIDAH FAUZIYAH',
      saldoAwal: -961000,
      totalMasuk: 0,
      totalKeluar: 0,
      saldoAkhir: -961000,
      trxCount: 0,
      hasLink: true,
    },
    [{ id: 't1', idLAB: 'lab-neg', tanggal: '2026-12-02', keterangan: 'Infaq', masuk: 500000, keluar: 0 }]
  );
  assert.equal(computed.saldoAwal, -961000);
  assert.equal(computed.saldoAkhir, -461000);
});

test('getLocalTodayISO and normalizeISODateInput preserve local dates reliably', () => {
  const lateNightLocal = new Date(2026, 11, 8, 23, 45, 0);
  assert.equal(getLocalTodayISO(lateNightLocal), '2026-12-08');
  assert.equal(normalizeISODateInput('2026-11-2'), '2026-11-02');
  assert.equal(normalizeISODateInput('2026/02/28'), '2026-02-28');
  assert.equal(normalizeISODateInput('2026-12-05T10:00:00Z'), '2026-12-05');
  assert.equal(normalizeISODateInput(''), '');
});

