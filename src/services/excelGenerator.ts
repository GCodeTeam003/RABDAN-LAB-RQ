import * as XLSX from 'xlsx';
import { LABRecord, TransaksiRecord } from '../types';
import { formatTanggalIndonesia } from '../utils/formatters';
import { groupAndDecorateRiwayatTransactions } from '../utils/rekapMerge';

export const EXCEL_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface TransaksiExcelOptions {
  periodLabel?: string;
  selectedLab?: LABRecord | null;
  isFiltered?: boolean;
  allTransactions?: TransaksiRecord[];
}

export interface TransaksiExcelRow {
  no: number;
  tanggalIso: string;
  tanggalFormatted: string;
  periodeLab: string;
  keterangan: string;
  masuk: number;
  keluar: number;
  saldo: number;
  kelompokGabung: string;
}

export interface TransaksiExcelData {
  filename: string;
  periodLabel: string;
  rows: TransaksiExcelRow[];
  totalMasuk: number;
  totalKeluar: number;
  selisih: number;
  openingSaldo: number | null;
  closingSaldo: number | null;
}

export interface GeneratedExcelResult {
  blob: Blob;
  url: string;
  filename: string;
  rowCount: number;
  totalMasuk: number;
  totalKeluar: number;
  periodLabel: string;
}

export function buildExcelFilename(selectedLab?: LABRecord | null): string {
  const raw = selectedLab
    ? `Transaksi_RQ_Ulul_Azmi_${selectedLab.bulan}_${selectedLab.tahun}.xlsx`
    : 'Transaksi_RQ_Ulul_Azmi_Semua_Periode.xlsx';
  return raw.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/_+/g, '_');
}

/**
 * Prepares structured, chronologically sorted transaction rows and financial totals
 * for Excel (.xlsx) export without mutating source records.
 */
export function buildTransaksiExcelData(
  transactions: TransaksiRecord[],
  labList: LABRecord[],
  options: TransaksiExcelOptions = {}
): TransaksiExcelData {
  const selectedLab = options.selectedLab || null;
  const isFiltered = Boolean(options.isFiltered);
  const labById = new Map<string, LABRecord>();
  (labList || []).forEach((l) => {
    if (l.id) labById.set(l.id, l);
  });

  // Annotate merge groups using the full transaction universe so merge labels stay accurate
  const decorated = groupAndDecorateRiwayatTransactions(
    transactions || [],
    labList || [],
    options.allTransactions || transactions || []
  );

  // Sort chronologically ascending for clean spreadsheet reading
  const sorted = [...decorated].sort((a, b) => {
    const cmp = (a.trx.tanggal || '').localeCompare(b.trx.tanggal || '');
    if (cmp !== 0) return cmp;
    return (a.trx.id || '').localeCompare(b.trx.id || '');
  });

  const useLabOpeningSaldo = Boolean(selectedLab && !isFiltered);
  const openingSaldo = useLabOpeningSaldo ? Number(selectedLab!.saldoAwal) || 0 : null;
  let runningSaldo = openingSaldo ?? 0;
  let totalMasuk = 0;
  let totalKeluar = 0;

  const rows: TransaksiExcelRow[] = sorted.map((item, idx) => {
    const trx = item.trx;
    const masuk = Math.round(Number(trx.masuk) || 0);
    const keluar = Math.round(Number(trx.keluar) || 0);
    totalMasuk += masuk;
    totalKeluar += keluar;
    runningSaldo += masuk - keluar;

    const linkedLab = labById.get(trx.idLAB);
    const periodeLab = linkedLab ? `${linkedLab.bulan} ${linkedLab.tahun}` : '-';
    const tanggalIso = trx.tanggal || '';

    return {
      no: idx + 1,
      tanggalIso,
      tanggalFormatted: formatTanggalIndonesia(tanggalIso) || tanggalIso || '-',
      periodeLab,
      keterangan: (trx.keterangan || '').trim() || '(Tanpa keterangan)',
      masuk,
      keluar,
      saldo: runningSaldo,
      kelompokGabung: item.mergeInfo ? item.mergeInfo.groupLabel : '-',
    };
  });

  const periodLabel =
    options.periodLabel ||
    (selectedLab ? `${selectedLab.bulan} ${selectedLab.tahun}` : 'Semua Periode');

  return {
    filename: buildExcelFilename(selectedLab),
    periodLabel,
    rows,
    totalMasuk,
    totalKeluar,
    selisih: totalMasuk - totalKeluar,
    openingSaldo,
    closingSaldo: useLabOpeningSaldo ? runningSaldo : null,
  };
}

/**
 * Generates an Excel (.xlsx) Blob containing formatted financial transaction rows and totals.
 */
export function generateTransaksiExcelBlob(
  transactions: TransaksiRecord[],
  labList: LABRecord[],
  options: TransaksiExcelOptions = {}
): GeneratedExcelResult {
  const data = buildTransaksiExcelData(transactions, labList, options);

  const aoa: Array<Array<string | number>> = [
    ['DAFTAR TRANSAKSI KEUANGAN'],
    ["RUMAH QUR'AN ULUL AZMI"],
    [`Periode: ${data.periodLabel}`, '', `Jumlah Transaksi: ${data.rows.length}`],
    [],
    [
      'No',
      'Tanggal',
      'Periode LAB',
      'Keterangan',
      'Uang Masuk (Rp)',
      'Uang Keluar (Rp)',
      data.openingSaldo !== null ? 'Saldo (Rp)' : 'Mutasi Kumulatif (Rp)',
      'Kelompok Gabung Rekap',
    ],
  ];

  if (data.openingSaldo !== null) {
    aoa.push([
      '',
      '',
      data.periodLabel,
      'Saldo Awal Kas',
      0,
      0,
      data.openingSaldo,
      '-',
    ]);
  }

  data.rows.forEach((row) => {
    aoa.push([
      row.no,
      row.tanggalFormatted,
      row.periodeLab,
      row.keterangan,
      row.masuk,
      row.keluar,
      row.saldo,
      row.kelompokGabung,
    ]);
  });

  aoa.push([]);
  aoa.push([
    '',
    '',
    '',
    'TOTAL',
    data.totalMasuk,
    data.totalKeluar,
    data.closingSaldo !== null ? data.closingSaldo : data.selisih,
    '',
  ]);

  if (data.closingSaldo !== null) {
    aoa.push(['', '', '', 'SALDO AWAL KAS', '', '', data.openingSaldo ?? 0, '']);
    aoa.push(['', '', '', 'SELISIH MUTASI (MASUK - KELUAR)', '', '', data.selisih, '']);
    aoa.push(['', '', '', 'SALDO AKHIR KAS', '', '', data.closingSaldo, '']);
  } else {
    aoa.push(['', '', '', 'SELISIH MUTASI (MASUK - KELUAR)', '', '', data.selisih, '']);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Set readable column widths
  ws['!cols'] = [
    { wch: 6 },  // No
    { wch: 18 }, // Tanggal
    { wch: 18 }, // Periode LAB
    { wch: 38 }, // Keterangan
    { wch: 18 }, // Uang Masuk
    { wch: 18 }, // Uang Keluar
    { wch: 20 }, // Saldo
    { wch: 26 }, // Kelompok Gabung
  ];

  // Apply numeric comma formatting to money columns (E, F, G) starting at row 6 (index 5)
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:H1');
  for (let r = 5; r <= range.e.r; r++) {
    for (const c of [4, 5, 6]) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (cell && cell.t === 'n') {
        cell.z = '#,##0';
      }
    }
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Transaksi');

  const wbArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([wbArray], { type: EXCEL_MIME_TYPE });
  const url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
    ? URL.createObjectURL(blob)
    : '';

  return {
    blob,
    url,
    filename: data.filename,
    rowCount: data.rows.length,
    totalMasuk: data.totalMasuk,
    totalKeluar: data.totalKeluar,
    periodLabel: data.periodLabel,
  };
}

export function downloadExcelFile(url: string, filename: string): void {
  if (!url) return;
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
