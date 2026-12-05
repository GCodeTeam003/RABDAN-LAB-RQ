import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatWhatsAppPhone,
  formatFileSize,
  buildWhatsAppSummaryMessage,
  buildTransaksiExcelWhatsAppMessage,
  buildWhatsAppSendUrl,
} from './whatsapp';
import { LABRecord, RABRecord } from '../types';

test('formatWhatsAppPhone normalizes Indonesian numbers to 62 format', () => {
  assert.equal(formatWhatsAppPhone('0812-3456-7890'), '6281234567890');
  assert.equal(formatWhatsAppPhone('+62 812 3456 7890'), '6281234567890');
  assert.equal(formatWhatsAppPhone('6281234567890'), '6281234567890');
  assert.equal(formatWhatsAppPhone('81234567890'), '6281234567890');
  assert.equal(formatWhatsAppPhone(''), '');
  assert.equal(formatWhatsAppPhone('123'), '');
});

test('formatFileSize formats bytes cleanly', () => {
  assert.equal(formatFileSize(0), '0 KB');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(324089), '316 KB');
});

test('buildWhatsAppSummaryMessage builds LAB and RAB summaries accurately', () => {
  const lab: LABRecord = {
    id: 'lab-1',
    bulan: 'November',
    tahun: 2026,
    nomor: '001/YMU/RQ/XI/2026',
    tanggal: '2026-11-01',
    saldoAwal: 100000,
    totalMasuk: 500000,
    totalKeluar: 200000,
    saldoAkhir: 400000,
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH FAUZIYAH',
    kota: 'Kibang Budi Jaya',
    trxCount: 2,
    hasLink: true,
    createdAt: '',
  };

  const labMsg = buildWhatsAppSummaryMessage('LAB', lab, 'LAB_RQ_Ulul_Azmi_November_2026.pdf');
  assert.match(labMsg, /Laporan Anggaran Bulanan \(LAB\)/);
  assert.match(labMsg, /November 2026/);
  assert.match(labMsg, /001\/YMU\/RQ\/XI\/2026/);
  assert.match(labMsg, /400\.000/);
  assert.match(labMsg, /LAB_RQ_Ulul_Azmi_November_2026\.pdf/);

  const rab: RABRecord = {
    id: 'rab-1',
    bulan: 'November',
    tahun: 2026,
    nomor: '001/YMU/RQ/XI/2026',
    tanggal: '2026-11-01',
    items: [{ id: '1', rincian: 'Beras', jumlah: 1500000 }],
    itemCount: 1,
    total: 1500000,
    ketuaRQ: 'AL MUTAQIN',
    bendaharaRQ: 'HAMIDAH FAUZIYAH',
    ketuaYayasan: 'MASRURI',
    kota: 'Kibang Budi Jaya',
    hasLink: true,
    createdAt: '',
  };

  const rabMsg = buildWhatsAppSummaryMessage('RAB', rab, 'RAB_RQ_Ulul_Azmi_November_2026.pdf');
  assert.match(rabMsg, /Rencana Anggaran Biaya \(RAB\)/);
  assert.match(rabMsg, /1 item/);
  assert.match(rabMsg, /1\.500\.000/);
  assert.match(rabMsg, /RAB_RQ_Ulul_Azmi_November_2026\.pdf/);
});

test('buildTransaksiExcelWhatsAppMessage formats transaction Excel summary accurately', () => {
  const msg = buildTransaksiExcelWhatsAppMessage(
    {
      periodLabel: 'November 2026',
      rowCount: 47,
      totalMasuk: 11953000,
      totalKeluar: 11908000,
    },
    'Transaksi_RQ_Ulul_Azmi_November_2026.xlsx'
  );
  assert.match(msg, /Rekap Transaksi Keuangan \(Excel\)/);
  assert.match(msg, /November 2026/);
  assert.match(msg, /47 catatan/);
  assert.match(msg, /45\.000/);
  assert.match(msg, /Transaksi_RQ_Ulul_Azmi_November_2026\.xlsx/);
});

test('buildWhatsAppSendUrl includes normalized phone when provided and omits when blank', () => {
  const withPhone = buildWhatsAppSendUrl('081234567890', 'Halo LAB');
  assert.match(withPhone, /^https:\/\/api\.whatsapp\.com\/send\?/);
  assert.match(withPhone, /phone=6281234567890/);
  assert.match(withPhone, /text=Halo\+LAB/);

  const withoutPhone = buildWhatsAppSendUrl('', 'Halo RAB');
  assert.equal(withoutPhone.includes('phone='), false);
  assert.match(withoutPhone, /text=Halo\+RAB/);
});
