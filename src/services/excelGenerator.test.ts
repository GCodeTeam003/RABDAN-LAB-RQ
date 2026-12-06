import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildExcelFilename,
  buildTransaksiExcelData,
  generateTransaksiExcelBlob,
  EXCEL_MIME_TYPE,
} from './excelGenerator';
import { LABRecord, TransaksiRecord } from '../types';

const sampleLab: LABRecord = {
  id: 'lab-nov-2026',
  nomor: '001/YMU/RQ/XI/2026',
  bulan: 'November',
  tahun: 2026,
  tanggal: '2026-11-30',
  kota: 'Kibang Budi Jaya',
  ketuaRQ: 'AL MUTAQIN',
  bendaharaRQ: 'HAMIDAH FAUZIYAH',
  saldoAwal: 500000,
  totalMasuk: 9453000,
  totalKeluar: 2000000,
  saldoAkhir: 7953000,
  trxCount: 3,
  hasLink: false,
  rekapMergeGroups: [
    {
      id: 'g-dapur',
      keterangan: 'Belanja Dapur (2x)',
      transaksiIds: ['t2', 't3'],
    },
  ],
};

const sampleTransactions: TransaksiRecord[] = [
  {
    id: 't3',
    idLAB: 'lab-nov-2026',
    tanggal: '2026-11-28',
    keterangan: 'Belanja Dapur',
    masuk: 0,
    keluar: 1000000,
  },
  {
    id: 't1',
    idLAB: 'lab-nov-2026',
    tanggal: '2026-11-02',
    keterangan: 'Infaq Santri',
    masuk: 9453000,
    keluar: 0,
  },
  {
    id: 't2',
    idLAB: 'lab-nov-2026',
    tanggal: '2026-11-05',
    keterangan: 'Belanja Dapur',
    masuk: 0,
    keluar: 1000000,
  },
];

test('buildExcelFilename generates safe filename for single LAB and all periods', () => {
  assert.equal(
    buildExcelFilename(sampleLab),
    'Transaksi_RQ_Ulul_Azmi_November_2026.xlsx'
  );
  assert.equal(
    buildExcelFilename(null),
    'Transaksi_RQ_Ulul_Azmi_Semua_Periode.xlsx'
  );
});

test('buildTransaksiExcelData sorts chronologically, preserves LAB opening/closing saldo, and includes merge labels', () => {
  const data = buildTransaksiExcelData(sampleTransactions, [sampleLab], {
    selectedLab: sampleLab,
    isFiltered: false,
    allTransactions: sampleTransactions,
  });

  assert.equal(data.rows.length, 3);
  assert.deepEqual(
    data.rows.map((r) => r.tanggalIso),
    ['2026-11-02', '2026-11-05', '2026-11-28']
  );
  assert.equal(data.openingSaldo, 500000);
  assert.equal(data.totalMasuk, 9453000);
  assert.equal(data.totalKeluar, 2000000);
  assert.equal(data.selisih, 7453000);
  assert.equal(data.closingSaldo, 7953000);
  assert.equal(data.rows[0].kelompokGabung, '-');
  assert.equal(data.rows[1].kelompokGabung, 'Belanja Dapur (2x)');
  assert.equal(data.rows[2].kelompokGabung, 'Belanja Dapur (2x)');
});

test('generateTransaksiExcelBlob outputs valid XLSX workbook readable by SheetJS', async () => {
  const result = generateTransaksiExcelBlob(sampleTransactions, [sampleLab], {
    selectedLab: sampleLab,
    isFiltered: false,
    allTransactions: sampleTransactions,
  });

  assert.equal(result.filename, 'Transaksi_RQ_Ulul_Azmi_November_2026.xlsx');
  assert.equal(result.rowCount, 3);
  assert.equal(result.totalMasuk, 9453000);
  assert.equal(result.totalKeluar, 2000000);
  assert.equal(result.blob.type, EXCEL_MIME_TYPE);
  assert.ok(result.blob.size > 1000);

  const buf = await result.blob.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  assert.ok(wb.SheetNames.includes('Transaksi'));

  const sheetRows = XLSX.utils.sheet_to_json<Array<string | number>>(wb.Sheets['Transaksi'], {
    header: 1,
  });
  assert.equal(sheetRows[0][0], 'DAFTAR TRANSAKSI KEUANGAN');
  assert.equal(sheetRows[1][0], "RUMAH QUR'AN ULUL AZMI");

  const totalRow = sheetRows.find((r) => r[3] === 'TOTAL');
  assert.ok(totalRow);
  assert.equal(totalRow[4], 9453000);
  assert.equal(totalRow[5], 2000000);
  assert.equal(totalRow[6], 7953000);
});

test('buildTransaksiExcelData handles negative LAB saldoAwal accurately', () => {
  const negLab: LABRecord = {
    ...sampleLab,
    id: 'lab-des-2026',
    bulan: 'Desember',
    saldoAwal: -961000,
  };
  const trxs: TransaksiRecord[] = [
    {
      id: 'td1',
      idLAB: 'lab-des-2026',
      tanggal: '2026-12-02',
      keterangan: 'Infaq Awal Bulan',
      masuk: 1500000,
      keluar: 0,
    },
    {
      id: 'td2',
      idLAB: 'lab-des-2026',
      tanggal: '2026-12-05',
      keterangan: 'Belanja Dapur',
      masuk: 0,
      keluar: 200000,
    },
  ];
  const data = buildTransaksiExcelData(trxs, [negLab], {
    selectedLab: negLab,
    isFiltered: false,
    allTransactions: trxs,
  });
  assert.equal(data.openingSaldo, -961000);
  assert.equal(data.rows[0].saldo, 539000);
  assert.equal(data.rows[1].saldo, 339000);
  assert.equal(data.closingSaldo, 339000);
});

