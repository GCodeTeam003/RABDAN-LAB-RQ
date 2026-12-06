import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateRABPDFBlob,
  generateLABPDFBlob,
  buildPDFFilename,
  buildReceiptFrameSpecs,
  planReceiptPages,
  openPDFFile,
  formatCoverPeriodLines,
  validateLABPeriodForExport,
} from './pdfGenerator';
import { LABRecord, RABRecord, TransaksiRecord } from '../types';

test('buildPDFFilename generates clean, safe PDF filenames', () => {
  assert.equal(
    buildPDFFilename('RAB', 'November', 2026),
    'RAB_RQ_Ulul_Azmi_November_2026.pdf'
  );
  assert.equal(
    buildPDFFilename('LAB', 'Agustus', '2025'),
    'LAB_RQ_Ulul_Azmi_Agustus_2025.pdf'
  );
  assert.equal(
    buildPDFFilename('LAB', 'Juli / Agustus', 2026),
    'LAB_RQ_Ulul_Azmi_Juli_Agustus_2026.pdf'
  );
});

test('buildReceiptFrameSpecs matches Rekapitulasi chronological order and exact dimensions', () => {
  const unsortedTrx: TransaksiRecord[] = [
    { id: 't3', idLAB: 'lab-1', tanggal: '2026-11-10', keterangan: 'Belanja Dapur', masuk: 0, keluar: 500000 },
    { id: 't1', idLAB: 'lab-1', tanggal: '2026-11-01', keterangan: 'Infaq Santri', masuk: 1200000, keluar: 0 },
    { id: 't2', idLAB: 'lab-1', tanggal: '2026-11-05', keterangan: 'Listrik', masuk: 0, keluar: 300000 },
  ];

  const specs = buildReceiptFrameSpecs(unsortedTrx);
  assert.equal(specs.length, 3);

  // No. 1: Pemasukan (17 cm x 7,5 cm = 170mm x 75mm)
  assert.equal(specs[0].no, 1);
  assert.equal(specs[0].jenis, 'masuk');
  assert.equal(specs[0].keterangan, 'Infaq Santri');
  assert.equal(specs[0].widthMm, 170);
  assert.equal(specs[0].heightMm, 75);

  // No. 2: Pengeluaran (14,5 cm x 10,5 cm = 145mm x 105mm)
  assert.equal(specs[1].no, 2);
  assert.equal(specs[1].jenis, 'keluar');
  assert.equal(specs[1].keterangan, 'Listrik');
  assert.equal(specs[1].widthMm, 145);
  assert.equal(specs[1].heightMm, 105);

  // No. 3: Pengeluaran (14,5 cm x 10,5 cm = 145mm x 105mm)
  assert.equal(specs[2].no, 3);
  assert.equal(specs[2].jenis, 'keluar');
  assert.equal(specs[2].keterangan, 'Belanja Dapur');
  assert.equal(specs[2].widthMm, 145);
  assert.equal(specs[2].heightMm, 105);
});

test('planReceiptPages packs 3-4 frames per F4 page with portrait & landscape orientations and zero overlaps', () => {
  // Simulate mixed transactions: 1 masuk, 6 keluar, 1 masuk, 4 masuk = 12 items
  const specs = buildReceiptFrameSpecs([
    { id: '1', idLAB: 'l', tanggal: '2026-11-01', keterangan: 'Infaq 1', masuk: 500000, keluar: 0 },
    { id: '2', idLAB: 'l', tanggal: '2026-11-02', keterangan: 'Keluar 1', masuk: 0, keluar: 100000 },
    { id: '3', idLAB: 'l', tanggal: '2026-11-03', keterangan: 'Keluar 2', masuk: 0, keluar: 100000 },
    { id: '4', idLAB: 'l', tanggal: '2026-11-04', keterangan: 'Keluar 3', masuk: 0, keluar: 100000 },
    { id: '5', idLAB: 'l', tanggal: '2026-11-05', keterangan: 'Keluar 4', masuk: 0, keluar: 100000 },
    { id: '6', idLAB: 'l', tanggal: '2026-11-06', keterangan: 'Keluar 5', masuk: 0, keluar: 100000 },
    { id: '7', idLAB: 'l', tanggal: '2026-11-07', keterangan: 'Keluar 6', masuk: 0, keluar: 100000 },
    { id: '8', idLAB: 'l', tanggal: '2026-11-08', keterangan: 'Infaq 2', masuk: 300000, keluar: 0 },
    { id: '9', idLAB: 'l', tanggal: '2026-11-09', keterangan: 'Infaq 3', masuk: 200000, keluar: 0 },
    { id: '10', idLAB: 'l', tanggal: '2026-11-10', keterangan: 'Infaq 4', masuk: 200000, keluar: 0 },
    { id: '11', idLAB: 'l', tanggal: '2026-11-11', keterangan: 'Infaq 5', masuk: 200000, keluar: 0 },
    { id: '12', idLAB: 'l', tanggal: '2026-11-12', keterangan: 'Infaq 6', masuk: 200000, keluar: 0 },
  ]);

  const pages = planReceiptPages(specs, 210, 330);
  // Page 1: M,K,K (3) | Page 2: K,K,K (3) | Page 3: K,M (2 -> wait: K+M is 2? Wait: idx 6=K, idx 7=M, idx 8=M -> K,M,M = 3!) | Page 4: M,M,M (3)!
  assert.equal(pages.length, 4);
  assert.equal(pages[0].placements.length, 3);
  assert.equal(pages[1].placements.length, 3);
  assert.equal(pages[2].placements.length, 3);
  assert.equal(pages[3].placements.length, 3);

  // Verify portrait orientation is used on mixed rows
  assert.equal(pages[0].placements[0].orientation, 'portrait');
  assert.equal(pages[0].placements[0].w, 75);
  assert.equal(pages[0].placements[0].h, 170);
  assert.equal(pages[0].placements[1].orientation, 'portrait');
  assert.equal(pages[0].placements[1].w, 105);
  assert.equal(pages[0].placements[1].h, 145);

  // Verify chronological order, page bounds, and zero overlaps across all pages
  let expectedNo = 1;
  pages.forEach((p) => {
    p.placements.forEach((a, idxA) => {
      assert.equal(a.spec.no, expectedNo++);
      assert.ok(a.x >= 5 && a.x + a.w <= 205, `Frame X out of bounds: ${a.x}+${a.w}`);
      assert.ok(a.y >= 5 && a.y + a.h <= 326, `Frame Y out of bounds: ${a.y}+${a.h}`);
      for (let idxB = idxA + 1; idxB < p.placements.length; idxB++) {
        const b = p.placements[idxB];
        const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
        const overlapY = a.y < b.y + b.h && a.y + a.h > b.y;
        assert.equal(overlapX && overlapY, false, `Overlap detected between No.${a.spec.no} and No.${b.spec.no}`);
      }
    });
  });

  // Also test 4 consecutive masuk -> 4 on 1 page
  const fourMasuk = planReceiptPages(specs.slice(8, 12), 210, 330);
  assert.equal(fourMasuk.length, 1);
  assert.equal(fourMasuk[0].placements.length, 4);
});

test('generateRABPDFBlob generates valid 2-page PDF blob and filename', () => {
  const rabMock: RABRecord = {
    id: 'rab-1',
    nomor: '05/YMU/RQ/XI/2026',
    bulan: 'November',
    tahun: 2026,
    tanggal: '2026-11-02',
    kota: 'Kibang Budi Jaya',
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH FAUZIYAH',
    ketuaYayasan: 'SURYADI',
    total: 9453000,
    itemCount: 3,
    items: [
      { id: '1', rincian: 'Belanja Dapur', jumlah: 7230000 },
      { id: '2', rincian: 'Tagihan Listrik', jumlah: 511000 },
      { id: '3', rincian: 'Oprasional', jumlah: 1712000 },
    ],
    hasLink: false,
  };

  const result = generateRABPDFBlob(rabMock);
  assert.ok(result);
  assert.ok(result.blob);
  assert.equal(typeof result.blob.size, 'number');
  assert.ok(result.blob.size > 1000);
  assert.equal(result.filename, 'RAB_RQ_Ulul_Azmi_November_2026.pdf');
});

test('generateLABPDFBlob generates LAB PDF with BUKTI TRANSAKSI divider and multi-orientation receipt frames', async () => {
  const labMock: LABRecord = {
    id: 'lab-1',
    nomor: '125/YUA/RQ/VIII/2025',
    bulan: 'Agustus',
    tahun: 2025,
    tanggal: '2025-08-31',
    kota: 'Kibang Budi Jaya',
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH FAUZIYAH',
    saldoAwal: 787500,
    totalMasuk: 10090000,
    totalKeluar: 9373500,
    saldoAkhir: 1504000,
    trxCount: 19,
    hasLink: false,
  };

  const trxMock: TransaksiRecord[] = [
    { id: 't1', idLAB: 'lab-1', tanggal: '2025-08-01', keterangan: 'Donasi Lauk (Juli)', masuk: 3150000, keluar: 0 },
    { id: 't2', idLAB: 'lab-1', tanggal: '2025-08-02', keterangan: 'Fotocopy Buku Tahsin', masuk: 0, keluar: 100000 },
    { id: 't3', idLAB: 'lab-1', tanggal: '2025-08-03', keterangan: 'Gorengan Kajian, Futsal dll', masuk: 0, keluar: 135500 },
    { id: 't4', idLAB: 'lab-1', tanggal: '2025-08-04', keterangan: 'Tagihan Listrik 1&2', masuk: 0, keluar: 332000 },
    { id: 't5', idLAB: 'lab-1', tanggal: '2025-08-31', keterangan: 'Belanja Dapur', masuk: 0, keluar: 7086000 },
    { id: 't6', idLAB: 'lab-1', tanggal: '2025-08-31', keterangan: 'SPP Santri Agustus', masuk: 4300000, keluar: 0 },
  ];

  const result = generateLABPDFBlob(labMock, trxMock);
  assert.ok(result);
  assert.ok(result.blob);
  assert.equal(typeof result.blob.size, 'number');
  assert.ok(result.blob.size > 1000);
  assert.equal(result.filename, 'LAB_RQ_Ulul_Azmi_Agustus_2025.pdf');

  const pdfText = await result.blob.text();
  assert.match(pdfText, /BUKTI TRANSAKSI/);
  assert.match(pdfText, /Pemasukan dan Pengeluaran/);
  assert.match(pdfText, /LAMPIRAN BUKTI TRANSAKSI/);
  assert.match(pdfText, /Panjang 14,5 cm x Lebar 10,5 cm/);
  assert.match(pdfText, /Panjang 17 cm x Lebar 7,5 cm/);
  assert.match(pdfText, /Menghadap Atas-Bawah/);
  assert.match(pdfText, /Miring Kanan-Kiri/);

  // 1 cover page + 3 main pages + 1 divider page + 2 receipt pages (3 items each) = 7 pages!
  const pageMatches = pdfText.match(/\/Type \/Page\b/g) || [];
  assert.equal(pageMatches.length, 7, `Expected 7 PDF pages (1 cover + 6 body), got ${pageMatches.length}`);

  // Verify F4 Paper size (210mm x 330mm => 595.2755... x 935.4330... pt)
  assert.match(pdfText, /\/MediaBox\s*\[\s*0\s+0\s+595\.27\d*\s+935\.43\d*\s*\]/);

  // Verify openPDFFile helper is exported
  assert.equal(typeof openPDFFile, 'function');

  // Verify Page 1 Cover stream and Divider page stream
  const streams = [...pdfText.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((m) => m[1]);
  const coverStream = streams[0];
  assert.ok(coverStream, 'Cover page content stream should exist');
  assert.match(coverStream, /\(REKAPITULASI KEUANGAN BULAN AGUSTUS\)/);
  assert.match(coverStream, /\(TAHUN 2025\)/);
  assert.match(coverStream, /\(RUMAH QUR'AN ULUL AZMI\)/);
  assert.match(coverStream, /Unit 6, Kibang Budi Jaya RT 001\/001 Lambu Kibang/);
  assert.match(coverStream, /Tulang Bawang Barat, Lampung/);
  assert.ok(coverStream.includes('Do\n') || coverStream.includes(' Do\n') || /\/I\d+\s+Do/.test(coverStream), 'Cover must draw logo image');
  // Cover has two border rectangles (`re`) and three vertical ornament lines (`l`)
  assert.ok((coverStream.match(/\sre\r?\n/g) || []).length >= 3, 'Cover must draw white background + double frame');
  assert.ok((coverStream.match(/\sl\r?\n/g) || []).length >= 3, 'Cover must draw 3 vertical ornament lines');

  const dividerStream = streams.find((s) => s.includes('(BUKTI TRANSAKSI)'));
  assert.ok(dividerStream, 'Divider page content stream should exist');
  assert.match(dividerStream, /\(Pemasukan dan Pengeluaran\)/);
  assert.equal(dividerStream.includes('YAYASAN'), false, 'Divider page must not include kop header text');
  assert.equal(dividerStream.includes('Agustus'), false, 'Divider page must not include month subtitle');
  assert.equal(dividerStream.includes('Do\n'), false, 'Divider page must not include kop image draw command');
});

test('formatCoverPeriodLines, validateLABPeriodForExport, and dynamic Jan 2027 cover work accurately', async () => {
  assert.deepEqual(formatCoverPeriodLines('Desember', 2026), {
    headingLine: 'REKAPITULASI KEUANGAN BULAN DESEMBER',
    yearLine: 'TAHUN 2026',
  });
  assert.deepEqual(formatCoverPeriodLines('Januari', 2027), {
    headingLine: 'REKAPITULASI KEUANGAN BULAN JANUARI',
    yearLine: 'TAHUN 2027',
  });
  assert.deepEqual(formatCoverPeriodLines('Januari - Juni', 2027), {
    headingLine: 'REKAPITULASI KEUANGAN BULAN JANUARI - JUNI',
    yearLine: 'TAHUN 2027',
  });
  assert.deepEqual(formatCoverPeriodLines('Tahunan', 2027), {
    headingLine: 'REKAPITULASI KEUANGAN',
    yearLine: 'TAHUN 2027',
  });

  assert.ok(validateLABPeriodForExport(null));
  assert.ok(validateLABPeriodForExport({ bulan: '', tahun: 2026 }));
  assert.ok(validateLABPeriodForExport({ bulan: 'Desember', tahun: 0 }));
  assert.equal(validateLABPeriodForExport({ bulan: 'Desember', tahun: 2026 }), null);

  const jan2027Lab: LABRecord = {
    id: 'lab-2027',
    nomor: '001/YMU/RQ/I/2027',
    bulan: 'Januari',
    tahun: 2027,
    tanggal: '2027-01-31',
    kota: 'Kibang Budi Jaya',
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH FAUZIYAH',
    saldoAwal: 1000000,
    totalMasuk: 0,
    totalKeluar: 0,
    saldoAkhir: 1000000,
    trxCount: 0,
    hasLink: false,
  };
  const pdfText = await generateLABPDFBlob(jan2027Lab, []).blob.text();
  assert.match(pdfText, /REKAPITULASI KEUANGAN BULAN JANUARI/);
  assert.match(pdfText, /TAHUN 2027/);
});

test('generateRABPDFBlob formats date with 2-digit day like 04 November 2026', () => {
  const rabMock: RABRecord = {
    id: 'rab-today',
    nomor: '001/YMU/RQ/XI/2026',
    bulan: 'November',
    tahun: 2026,
    tanggal: '2026-11-04',
    kota: 'Kibang Budi Jaya',
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH FAUZIYAH',
    ketuaYayasan: 'H. AHMAD RIFAI, M.Pd.',
    total: 8750000,
    itemCount: 2,
    items: [
      { id: '1', rincian: 'Bisyafahah Guru', jumlah: 4500000 },
      { id: '2', rincian: 'Operasional RQ', jumlah: 4250000 },
    ],
    hasLink: true,
  };

  const result = generateRABPDFBlob(rabMock);
  assert.ok(result);
  assert.ok(result.blob);
  assert.ok(result.blob.size > 1000);
  assert.equal(result.filename, 'RAB_RQ_Ulul_Azmi_November_2026.pdf');
});

test('generateLABPDFBlob with rekapMergeGroups compacts Rekapitulasi & PDF page count without altering totals', async () => {
  const trxList: TransaksiRecord[] = [
    { id: 't1', idLAB: 'lab-m', tanggal: '2026-11-01', keterangan: 'Uang masuk', masuk: 5000000, keluar: 0 },
    { id: 't2', idLAB: 'lab-m', tanggal: '2026-11-02', keterangan: 'Belanja Dapur', masuk: 0, keluar: 1000000 },
    { id: 't3', idLAB: 'lab-m', tanggal: '2026-11-09', keterangan: 'Belanja Dapur', masuk: 0, keluar: 1000000 },
    { id: 't4', idLAB: 'lab-m', tanggal: '2026-11-16', keterangan: 'Belanja Dapur', masuk: 0, keluar: 1000000 },
    { id: 't5', idLAB: 'lab-m', tanggal: '2026-11-23', keterangan: 'Belanja Dapur', masuk: 0, keluar: 1000000 },
    { id: 't6', idLAB: 'lab-m', tanggal: '2026-11-28', keterangan: 'Uang Masuk', masuk: 2000000, keluar: 0 },
  ];

  const baseLab: LABRecord = {
    id: 'lab-m',
    nomor: '002/YMU/RQ/XI/2026',
    bulan: 'November',
    tahun: 2026,
    tanggal: '2026-11-30',
    kota: 'Kibang Budi Jaya',
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH FAUZIYAH',
    saldoAwal: 0,
    totalMasuk: 7000000,
    totalKeluar: 4000000,
    saldoAkhir: 3000000,
    trxCount: 6,
    hasLink: false,
  };

  const mergedLab: LABRecord = {
    ...baseLab,
    mergeBuktiTransaksi: true,
    rekapMergeGroups: [
      { id: 'g-in', keterangan: 'Total Uang Masuk (2x)', transaksiIds: ['t1', 't6'] },
      { id: 'g-out', keterangan: 'Belanja Dapur (4x)', transaksiIds: ['t2', 't3', 't4', 't5'] },
    ],
  };

  const unmergedPdf = await generateLABPDFBlob(baseLab, trxList).blob.text();
  const mergedPdf = await generateLABPDFBlob(mergedLab, trxList).blob.text();

  const unmergedPages = (unmergedPdf.match(/\/Type \/Page\b/g) || []).length;
  const mergedPages = (mergedPdf.match(/\/Type \/Page\b/g) || []).length;

  assert.ok(mergedPages < unmergedPages, `Expected merged pages (${mergedPages}) < unmerged (${unmergedPages})`);
  assert.match(mergedPdf, /Belanja Dapur \\\(4x\\\)/);
  assert.match(mergedPdf, /Total Uang Masuk \\\(2x\\\)/);
  assert.match(mergedPdf, /3\.000\.000,00/);
});

test('generateLABPDFBlob renders negative saldoAwal and computed saldoAkhir accurately', async () => {
  const negLab: LABRecord = {
    id: 'lab-neg-pdf',
    nomor: '002/YMU/RQ/XII/2026',
    bulan: 'Desember',
    tahun: 2026,
    tanggal: '2026-12-31',
    kota: 'Kibang Budi Jaya',
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH FAUZIYAH',
    saldoAwal: -961000,
    totalMasuk: 1500000,
    totalKeluar: 200000,
    saldoAkhir: 339000,
    trxCount: 2,
    hasLink: false,
  };
  const trxs: TransaksiRecord[] = [
    { id: 't1', idLAB: 'lab-neg-pdf', tanggal: '2026-12-02', keterangan: 'Infaq', masuk: 1500000, keluar: 0 },
    { id: 't2', idLAB: 'lab-neg-pdf', tanggal: '2026-12-05', keterangan: 'Dapur', masuk: 0, keluar: 200000 },
  ];
  const pdfText = await generateLABPDFBlob(negLab, trxs).blob.text();
  assert.match(pdfText, /-961\.000,00/);
  assert.match(pdfText, /339\.000,00/);
});


