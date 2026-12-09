import { LABRecord, TransaksiRecord } from '../types';

/**
 * Utility functions for RAB & LAB Rumah Qur'an Ulul Azmi
 */

export const BULAN_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
] as const;

export type BulanName = typeof BULAN_NAMES[number];

const ROMAN_MONTHS: Record<string, string> = {
  januari: 'I',
  februari: 'II',
  maret: 'III',
  april: 'IV',
  mei: 'V',
  juni: 'VI',
  juli: 'VII',
  agustus: 'VIII',
  september: 'IX',
  oktober: 'X',
  november: 'XI',
  desember: 'XII',
};

/**
 * Returns Roman numeral for a given month name (or 1-12 index)
 */
export function getRomanMonth(month: string | number): string {
  if (typeof month === 'number') {
    const names = BULAN_NAMES;
    if (month >= 1 && month <= 12) {
      return ROMAN_MONTHS[names[month - 1].toLowerCase()] || 'I';
    }
    return 'I';
  }
  const clean = String(month || '').trim().toLowerCase();
  return ROMAN_MONTHS[clean] || 'I';
}

/**
 * Generates official letter number format: [nomor]/YMU/RQ/[bulan_romawi]/[tahun]
 * Example: 001/YMU/RQ/XI/2026
 */
export function formatNomorSurat(
  sequence: number,
  bulan: string | number,
  tahun: number | string,
  entity: string = 'YMU/RQ'
): string {
  const padded = String(Math.max(1, sequence)).padStart(3, '0');
  const roman = getRomanMonth(bulan);
  const year = String(tahun || new Date().getFullYear()).trim();
  return `${padded}/${entity}/${roman}/${year}`;
}

/**
 * Formats a numeric amount to Indonesian Rupiah representation: Rp 1.250.000
 */
export function formatRupiah(amount: number | string | null | undefined): string {
  const val = Math.round(Number(amount) || 0);
  return 'Rp ' + val.toLocaleString('id-ID');
}

/**
 * Parses numeric input safely
 */
export function parseNumber(val: any): number {
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  if (!val) return 0;
  const cleaned = String(val).replace(/[^0-9.-]+/g, '');
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : parsed;
}

/**
 * Sums up RAB items
 */
export function calculateRABTotal(items: Array<{ jumlah: number | string }>): number {
  if (!Array.isArray(items)) return 0;
  return items.reduce((acc, item) => acc + parseNumber(item.jumlah), 0);
}

/**
 * Calculates LAB summary: total masuk, total keluar, and final balance
 */
export function calculateLABBalance(
  saldoAwal: number | string,
  transactions: Array<{ masuk?: number | string; keluar?: number | string }>
): {
  saldoAwal: number;
  totalMasuk: number;
  totalKeluar: number;
  saldoAkhir: number;
} {
  const awal = parseNumber(saldoAwal);
  let totalMasuk = 0;
  let totalKeluar = 0;

  if (Array.isArray(transactions)) {
    for (const trx of transactions) {
      totalMasuk += parseNumber(trx.masuk);
      totalKeluar += parseNumber(trx.keluar);
    }
  }

  const saldoAkhir = awal + totalMasuk - totalKeluar;
  return {
    saldoAwal: awal,
    totalMasuk,
    totalKeluar,
    saldoAkhir,
  };
}

/**
 * Computes an updated LABRecord with exact totalMasuk, totalKeluar, saldoAkhir,
 * and trxCount calculated dynamically from matching transactions.
 */
export function computeLABRecord(
  lab: LABRecord,
  transactions: TransaksiRecord[]
): LABRecord {
  if (!lab) return lab;
  const matchingTrx = (transactions || []).filter((t) => t.idLAB === lab.id);
  const balance = calculateLABBalance(lab.saldoAwal, matchingTrx);
  return {
    ...lab,
    totalMasuk: balance.totalMasuk,
    totalKeluar: balance.totalKeluar,
    saldoAkhir: balance.saldoAkhir,
    trxCount: matchingTrx.length,
  };
}

/**
 * Format ISO date string (YYYY-MM-DD) to Indonesian long format: 03 November 2026
 */
export function formatTanggalIndonesia(isoDateStr: string): string {
  if (!isoDateStr) return '';
  try {
    const [year, month, day] = isoDateStr.split('-');
    const mIdx = parseInt(month, 10) - 1;
    if (mIdx >= 0 && mIdx < BULAN_NAMES.length) {
      return `${parseInt(day, 10)} ${BULAN_NAMES[mIdx]} ${year}`;
    }
  } catch (e) {
    // fallback
  }
  return isoDateStr;
}

/**
 * Returns today's date in YYYY-MM-DD using the user's local timezone (avoids UTC day lag).
 */
export function getLocalTodayISO(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Normalizes a date string (e.g. "2026-11-2" or "2026/11/02") into YYYY-MM-DD for <input type="date">
 * without resetting valid dates to today.
 */
export function normalizeISODateInput(rawDate: string | null | undefined): string {
  const clean = String(rawDate || '').trim();
  if (!clean) return '';
  const match = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (match) {
    const [, y, m, d] = match;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return clean;
}

/**
 * Format city and ISO date string for official letter heading/signature:
 * e.g. "Kibang Budi Jaya, 8 November 2026"
 */
export function formatTanggalSurat(kota: string, isoDateStr: string): string {
  const city = (kota || 'Kibang Budi Jaya').trim();
  const dateFormatted = formatTanggalIndonesia(isoDateStr);
  return dateFormatted ? `${city}, ${dateFormatted}` : city;
}

/**
 * Validates Daftar Anggaran Rincian items before saving an edited or new RAB.
 * Returns a clean normalized list or an error string.
 */
export function validateRABItems(
  items: Array<{ id?: string; rincian?: string; jumlah?: number | string }>
): { ok: true; cleanItems: Array<{ id: string; rincian: string; jumlah: number }> } | { ok: false; error: string } {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'Minimal harus ada 1 item pada Daftar Anggaran Rincian.' };
  }

  const cleanItems: Array<{ id: string; rincian: string; jumlah: number }> = [];
  for (let i = 0; i < items.length; i++) {
    const raw = items[i];
    const rincian = String(raw?.rincian ?? '').trim();
    const jumlah = Math.round(parseNumber(raw?.jumlah));
    if (!rincian) {
      return { ok: false, error: `Item #${i + 1}: Rincian kebutuhan belum diisi.` };
    }
    if (rincian.length > 300) {
      return { ok: false, error: `Item #${i + 1}: Rincian maksimal 300 karakter.` };
    }
    if (!Number.isFinite(jumlah) || jumlah <= 0) {
      return { ok: false, error: `Item #${i + 1}: Jumlah anggaran harus lebih dari Rp 0.` };
    }
    cleanItems.push({
      id: String(raw?.id || `rab-item-${i + 1}-${Date.now()}`).slice(0, 100),
      rincian,
      jumlah,
    });
  }

  return { ok: true, cleanItems };
}

/**
 * Returns an updated RABRecord with recalculated total and itemCount from edited Daftar Anggaran Rincian.
 */
export function computeUpdatedRABRecord<
  T extends {
    items: Array<{ id: string; rincian: string; jumlah: number }>;
    total: number;
    itemCount: number;
  }
>(
  rab: T,
  cleanItems: Array<{ id: string; rincian: string; jumlah: number }>,
  metadataOverrides?: Partial<T>
): T {
  const total = calculateRABTotal(cleanItems);
  return {
    ...rab,
    ...(metadataOverrides || {}),
    items: cleanItems,
    itemCount: cleanItems.length,
    total,
  };
}

