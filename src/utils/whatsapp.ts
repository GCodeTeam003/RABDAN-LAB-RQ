import { LABRecord, RABRecord } from '../types';
import { formatRupiah, formatTanggalIndonesia } from './formatters';

export const WA_LAST_PHONE_KEY = 'fia_wa_last_phone';

/**
 * Normalizes Indonesian or international phone numbers into WhatsApp digit format (e.g., 6281234567890).
 * Returns an empty string if the input has no valid digits (allowing contact picker in WhatsApp).
 */
export function formatWhatsAppPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits || digits.length < 7) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

/**
 * Formats file byte size into a human-readable string (e.g., "316 KB").
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Builds a structured Indonesian WhatsApp cover message for an official LAB or RAB PDF.
 */
export function buildWhatsAppSummaryMessage(
  type: 'LAB' | 'RAB',
  doc: LABRecord | RABRecord,
  filename: string
): string {
  const tanggalLabel = formatTanggalIndonesia(doc.tanggal) || doc.tanggal || '-';

  if (type === 'LAB') {
    const lab = doc as LABRecord;
    return [
      "Assalamu'alaikum Wr. Wb.",
      'Berikut kami sampaikan *Laporan Anggaran Bulanan (LAB)* Rumah Qur\'an Ulul Azmi:',
      '',
      `• Periode: ${lab.bulan} ${lab.tahun}`,
      `• Nomor Surat: ${lab.nomor}`,
      `• Tanggal Surat: ${tanggalLabel}`,
      `• Saldo Awal: ${formatRupiah(lab.saldoAwal)}`,
      `• Total Masuk: +${formatRupiah(lab.totalMasuk)}`,
      `• Total Keluar: -${formatRupiah(lab.totalKeluar)}`,
      `• *Saldo Akhir: ${formatRupiah(lab.saldoAkhir)}*`,
      '',
      `File PDF terlampir: ${filename}`,
      'Jazakumullahu khairan katsiran.',
    ].join('\n');
  }

  const rab = doc as RABRecord;
  return [
    "Assalamu'alaikum Wr. Wb.",
    'Berikut kami sampaikan *Rencana Anggaran Biaya (RAB)* Rumah Qur\'an Ulul Azmi:',
    '',
    `• Periode: ${rab.bulan} ${rab.tahun}`,
    `• Nomor Surat: ${rab.nomor}`,
    `• Tanggal Surat: ${tanggalLabel}`,
    `• Jumlah Rincian: ${rab.itemCount ?? rab.items?.length ?? 0} item`,
    `• *Total Anggaran: ${formatRupiah(rab.total)}*`,
    '',
    `File PDF terlampir: ${filename}`,
    'Jazakumullahu khairan katsiran.',
  ].join('\n');
}

/**
 * Builds an official WhatsApp cover message for an exported Transaksi Excel (.xlsx) workbook.
 */
export function buildTransaksiExcelWhatsAppMessage(
  summary: {
    periodLabel: string;
    rowCount: number;
    totalMasuk: number;
    totalKeluar: number;
  },
  filename: string
): string {
  const selisih = summary.totalMasuk - summary.totalKeluar;
  return [
    "Assalamu'alaikum Wr. Wb.",
    "Berikut kami sampaikan *Rekap Transaksi Keuangan (Excel)* Rumah Qur'an Ulul Azmi:",
    '',
    `• Periode: ${summary.periodLabel}`,
    `• Jumlah Transaksi: ${summary.rowCount} catatan`,
    `• Total Masuk: +${formatRupiah(summary.totalMasuk)}`,
    `• Total Keluar: -${formatRupiah(summary.totalKeluar)}`,
    `• *Selisih Mutasi: ${formatRupiah(selisih)}*`,
    '',
    `File Excel terlampir: ${filename}`,
    'Jazakumullahu khairan katsiran.',
  ].join('\n');
}

/**
 * Builds an official WhatsApp send URL (works across WhatsApp Web, Desktop, and Mobile).
 */
export function buildWhatsAppSendUrl(phoneRaw: string, message: string): string {
  const normalizedPhone = formatWhatsAppPhone(phoneRaw);
  const params = new URLSearchParams();
  if (normalizedPhone) {
    params.set('phone', normalizedPhone);
  }
  if (message.trim()) {
    params.set('text', message);
  }
  return `https://api.whatsapp.com/send?${params.toString()}`;
}

/**
 * Checks if the current browser supports Web Share API with binary file attachments.
 */
export function canShareFile(blob: Blob, filename: string, mimeType?: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof File === 'undefined') {
    return false;
  }
  try {
    const file = new File([blob], filename, {
      type: mimeType || blob.type || 'application/octet-stream',
    });
    if (typeof navigator.canShare === 'function') {
      return navigator.canShare({ files: [file] });
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Checks if the current browser supports Web Share API with binary PDF file attachments.
 */
export function canSharePDFFile(blob: Blob, filename: string): boolean {
  return canShareFile(blob, filename, 'application/pdf');
}
