import { jsPDF } from 'jspdf';
import { LABRecord, RABRecord, TransaksiRecord } from '../types';
import { LOGO_RQ_BASE64 } from './logoBase64';
import { COVER_LOGO_RQ_BASE64 } from './coverLogoBase64';
import { KOP_SURAT_BASE64 } from './kopSuratBase64';
import { buildMergedRekapRows, RekapRow } from '../utils/rekapMerge';

/**
 * Builds a clean, safe, descriptive PDF filename for RAB or LAB documents.
 * Example: LAB_RQ_Ulul_Azmi_Agustus_2025.pdf
 */
export function buildPDFFilename(
  type: 'RAB' | 'LAB',
  bulan: string,
  tahun: number | string
): string {
  const cleanBulan = String(bulan || 'Bulan')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Bulan';
  const cleanTahun = String(tahun || new Date().getFullYear())
    .trim()
    .replace(/[^0-9a-zA-Z]+/g, '') || String(new Date().getFullYear());
  return `${type}_RQ_Ulul_Azmi_${cleanBulan}_${cleanTahun}.pdf`;
}

/**
 * Triggers an immediate direct browser download of a PDF Blob URL without popup windows.
 */
export function downloadPDFFile(url: string, filename: string): void {
  if (typeof document === 'undefined' || !url) return;
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'dokumen.pdf';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Opens a generated PDF Blob URL directly in a new browser tab/viewer without an intermediate preview modal.
 */
export function openPDFFile(url: string): void {
  if (typeof document === 'undefined' || !url) return;
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export interface ReceiptFrameSpec {
  no: number;
  tanggal: string;
  keterangan: string;
  jenis: 'masuk' | 'keluar';
  nominal: number;
  widthMm: number;
  heightMm: number;
  dimensionLabel: string;
}

/**
 * Builds receipt frame specifications in the exact chronological order of
 * REKAPITULASI KEUANGAN:
 * - Pengeluaran / uang keluar: Panjang 14,5 cm (145 mm) x Lebar 10,5 cm (105 mm)
 * - Pemasukan / uang masuk: Panjang 17 cm (170 mm) x Lebar 7,5 cm (75 mm)
 */
export function buildReceiptFrameSpecs(transactions: TransaksiRecord[]): ReceiptFrameSpec[] {
  const sortedTrx = [...(transactions || [])].sort((a, b) =>
    (a.tanggal || '').localeCompare(b.tanggal || '')
  );
  const specs: ReceiptFrameSpec[] = [];

  sortedTrx.forEach((trx, idx) => {
    const no = idx + 1;
    const masuk = Number(trx.masuk) || 0;
    const keluar = Number(trx.keluar) || 0;

    if (masuk > 0) {
      specs.push({
        no,
        tanggal: trx.tanggal || '',
        keterangan: trx.keterangan || '-',
        jenis: 'masuk',
        nominal: masuk,
        widthMm: 170,
        heightMm: 75,
        dimensionLabel: 'Panjang 17 cm x Lebar 7,5 cm',
      });
    }
    if (keluar > 0) {
      specs.push({
        no,
        tanggal: trx.tanggal || '',
        keterangan: trx.keterangan || '-',
        jenis: 'keluar',
        nominal: keluar,
        widthMm: 145,
        heightMm: 105,
        dimensionLabel: 'Panjang 14,5 cm x Lebar 10,5 cm',
      });
    }
  });

  return specs;
}

/**
 * Builds receipt frame specifications matching merged Rekapitulasi Keuangan rows
 * so frame numbers and descriptions align 1:1 with the compact Rekapitulasi table.
 */
export function buildReceiptFrameSpecsFromRekapRows(rows: RekapRow[]): ReceiptFrameSpec[] {
  const specs: ReceiptFrameSpec[] = [];

  (rows || []).forEach((row) => {
    const masuk = Number(row.masuk) || 0;
    const keluar = Number(row.keluar) || 0;

    if (masuk > 0) {
      specs.push({
        no: row.no,
        tanggal: row.tanggalDisplay || row.tanggalRaw || '',
        keterangan: row.keterangan || '-',
        jenis: 'masuk',
        nominal: masuk,
        widthMm: 170,
        heightMm: 75,
        dimensionLabel: 'Panjang 17 cm x Lebar 7,5 cm',
      });
    }
    if (keluar > 0) {
      specs.push({
        no: row.no,
        tanggal: row.tanggalDisplay || row.tanggalRaw || '',
        keterangan: row.keterangan || '-',
        jenis: 'keluar',
        nominal: keluar,
        widthMm: 145,
        heightMm: 105,
        dimensionLabel: 'Panjang 14,5 cm x Lebar 10,5 cm',
      });
    }
  });

  return specs;
}

export interface PlannedReceiptPlacement {
  spec: ReceiptFrameSpec;
  orientation: 'landscape' | 'portrait';
  x: number;
  y: number;
  w: number;
  h: number;
  labelPlacement: 'top' | 'right';
  labelX: number;
  labelY: number;
  labelMaxWidth: number;
}

export interface PlannedReceiptPage {
  pageIndex: number;
  compactHeader: boolean;
  placements: PlannedReceiptPlacement[];
}

/**
 * Plans multi-orientation (landscape & portrait) 2D placement of receipt frames on F4 (210x330mm)
 * pages while strictly preserving the chronological transaction order from Rekapitulasi Keuangan,
 * allowing 3-4 receipts per page without altering the physical frame dimensions.
 */
export function planReceiptPages(
  specs: ReceiptFrameSpec[],
  pageWidth = 210,
  _pageHeight = 330
): PlannedReceiptPage[] {
  const pages: PlannedReceiptPage[] = [];
  const n = specs.length;
  let i = 0;

  while (i < n) {
    const pageIndex = pages.length;
    const s0 = specs[i];
    const s1 = i + 1 < n ? specs[i + 1] : null;
    const s2 = i + 2 < n ? specs[i + 2] : null;
    const s3 = i + 3 < n ? specs[i + 3] : null;

    // 1. 4 consecutive Pemasukan -> 4 Landscape (170x75mm) stacked vertically (4 per page)
    if (
      s0.jenis === 'masuk' &&
      s1?.jenis === 'masuk' &&
      s2?.jenis === 'masuk' &&
      s3?.jenis === 'masuk'
    ) {
      const placements: PlannedReceiptPlacement[] = [s0, s1, s2, s3].map((spec, k) => {
        const labelY = 5.5 + k * 80.5;
        const frameY = labelY + 3.5;
        const frameX = (pageWidth - spec.widthMm) / 2;
        return {
          spec,
          orientation: 'landscape',
          x: frameX,
          y: frameY,
          w: spec.widthMm,
          h: spec.heightMm,
          labelPlacement: 'top',
          labelX: frameX,
          labelY: labelY + 2.6,
          labelMaxWidth: spec.widthMm,
        };
      });
      pages.push({ pageIndex, compactHeader: true, placements });
      i += 4;
      continue;
    }

    // 2. Pair where at least one is Pemasukan (M+M, M+K, or K+M) -> 2 Portrait side-by-side + 1 Landscape below (3 per page)
    if (s1 && (s0.jenis === 'masuk' || s1.jenis === 'masuk')) {
      const w1 = s0.heightMm; // portrait width: 75 or 105
      const h1 = s0.widthMm;  // portrait height: 170 or 145
      const w2 = s1.heightMm;
      const h2 = s1.widthMm;
      const gapX = w1 + w2 === 150 ? 16 : 8;
      const totalW = w1 + gapX + w2;
      const x1 = (pageWidth - totalW) / 2;
      const x2 = x1 + w1 + gapX;

      const labelYRow1 = 22.5;
      const frameYRow1 = 31;

      const placements: PlannedReceiptPlacement[] = [
        {
          spec: s0,
          orientation: 'portrait',
          x: x1,
          y: frameYRow1,
          w: w1,
          h: h1,
          labelPlacement: 'top',
          labelX: x1,
          labelY: labelYRow1 + 2.5,
          labelMaxWidth: w1,
        },
        {
          spec: s1,
          orientation: 'portrait',
          x: x2,
          y: frameYRow1,
          w: w2,
          h: h2,
          labelPlacement: 'top',
          labelX: x2,
          labelY: labelYRow1 + 2.5,
          labelMaxWidth: w2,
        },
      ];

      if (s2) {
        const row1Bottom = frameYRow1 + Math.max(h1, h2);
        const labelYRow2 = row1Bottom + 5;
        const frameYRow2 = labelYRow2 + 6;
        const frameX3 = (pageWidth - s2.widthMm) / 2;
        placements.push({
          spec: s2,
          orientation: 'landscape',
          x: frameX3,
          y: frameYRow2,
          w: s2.widthMm,
          h: s2.heightMm,
          labelPlacement: 'top',
          labelX: frameX3,
          labelY: labelYRow2 + 4,
          labelMaxWidth: s2.widthMm,
        });
        i += 3;
      } else {
        i += 2;
      }

      pages.push({ pageIndex, compactHeader: false, placements });
      continue;
    }

    // 3. K, K, M -> 1 Landscape Pengeluaran on top + 1 Portrait Pengeluaran & 1 Portrait Pemasukan side-by-side below (3 per page)
    if (s0.jenis === 'keluar' && s1?.jenis === 'keluar' && s2?.jenis === 'masuk') {
      const frameYTop = 23;
      const row2LabelY = frameYTop + s0.heightMm + 5; // 133
      const row2FrameY = row2LabelY + 8.5; // 141.5
      const w2 = s1.heightMm; // 105
      const h2 = s1.widthMm;  // 145
      const w3 = s2.heightMm; // 75
      const h3 = s2.widthMm;  // 170
      const gapX = 8;
      const totalW = w2 + gapX + w3; // 188
      const x2 = (pageWidth - totalW) / 2; // 11
      const x3 = x2 + w2 + gapX; // 124

      const placements: PlannedReceiptPlacement[] = [
        {
          spec: s0,
          orientation: 'landscape',
          x: 10,
          y: frameYTop,
          w: s0.widthMm,
          h: s0.heightMm,
          labelPlacement: 'right',
          labelX: 159,
          labelY: frameYTop + 4,
          labelMaxWidth: 43,
        },
        {
          spec: s1,
          orientation: 'portrait',
          x: x2,
          y: row2FrameY,
          w: w2,
          h: h2,
          labelPlacement: 'top',
          labelX: x2,
          labelY: row2LabelY + 2.5,
          labelMaxWidth: w2,
        },
        {
          spec: s2,
          orientation: 'portrait',
          x: x3,
          y: row2FrameY,
          w: w3,
          h: h3,
          labelPlacement: 'top',
          labelX: x3,
          labelY: row2LabelY + 2.5,
          labelMaxWidth: w3,
        },
      ];

      pages.push({ pageIndex, compactHeader: false, placements });
      i += 3;
      continue;
    }

    // 4. 3 consecutive Pengeluaran (K, K, K) -> 3 Landscape (145x105mm) with right-side labels (3 per page)
    if (s0.jenis === 'keluar' && s1?.jenis === 'keluar' && s2?.jenis === 'keluar') {
      const placements: PlannedReceiptPlacement[] = [s0, s1, s2].map((spec, k) => {
        const frameY = 5.5 + k * 107.5;
        return {
          spec,
          orientation: 'landscape',
          x: 10,
          y: frameY,
          w: spec.widthMm,
          h: spec.heightMm,
          labelPlacement: 'right',
          labelX: 159,
          labelY: frameY + 4,
          labelMaxWidth: 43,
        };
      });
      pages.push({ pageIndex, compactHeader: true, placements });
      i += 3;
      continue;
    }

    // 5. Fallback for trailing 1 or 2 items (e.g. K or K, K)
    const placements: PlannedReceiptPlacement[] = [];
    let curY = 25;
    const trailing = s1 ? [s0, s1] : [s0];
    trailing.forEach((spec) => {
      const frameX = (pageWidth - spec.widthMm) / 2;
      placements.push({
        spec,
        orientation: 'landscape',
        x: frameX,
        y: curY + 6,
        w: spec.widthMm,
        h: spec.heightMm,
        labelPlacement: 'top',
        labelX: frameX,
        labelY: curY + 4,
        labelMaxWidth: spec.widthMm,
      });
      curY += 6 + spec.heightMm + 10;
    });

    pages.push({ pageIndex, compactHeader: false, placements });
    i += trailing.length;
  }

  return pages;
}

// Helper to format currency exactly as in sample PDFs
function formatCurrency(amount: number, withDecimals = false): string {
  const num = Math.round(Number(amount) || 0);
  const formatted = num.toLocaleString('id-ID');
  return withDecimals ? `Rp ${formatted},00` : `Rp ${formatted}`;
}

// Format date to Indonesian (e.g. "31 Agustus 2025" or "02 November 2026")
function formatFullDate(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const months = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const day = String(d.getDate()).padStart(2, '0');
    const month = months[d.getMonth()];
    const year = d.getFullYear();
    return `${day} ${month} ${year}`;
  } catch {
    return dateStr;
  }
}

// Generate rendered Arabic header image using HTML5 Canvas for flawless cursive rendering
function getArabicHeaderDataURL(): string {
  try {
    if (typeof document === 'undefined') return '';
    const canvas = document.createElement('canvas');
    canvas.width = 650;
    canvas.height = 170;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';

    // Line 1: Title (Bold)
    ctx.font = 'bold 38px "Traditional Arabic", "Amiri", "Times New Roman", "Scheherazade", serif';
    ctx.fillText('بيت القرآن أولو العزم', 640, 42);

    // Line 2: Address line 1
    ctx.font = 'normal 24px "Traditional Arabic", "Amiri", "Times New Roman", serif';
    ctx.fillText('أونيت 6، كيبانج بودي جايا، لمبو كيبانج', 640, 88);

    // Line 3: Address line 2
    ctx.font = 'normal 24px "Traditional Arabic", "Amiri", "Times New Roman", serif';
    ctx.fillText('توالنج بوانج غربي 34388 لمبونج', 640, 132);

    return canvas.toDataURL('image/png');
  } catch (e) {
    return '';
  }
}

/**
 * Draws the official standardized Kop Surat of Rumah Qur'an Ulul Azmi
 * using the newly uploaded official Kop image.
 */
function drawOfficialKopSurat(doc: jsPDF): number {
  const kopX = 15;
  const kopY = 10;
  const kopW = 180;
  // Aspect ratio is 4999 / 930 = 5.3752688
  const kopH = kopW / 5.3752688; // ~33.486 mm

  try {
    if (KOP_SURAT_BASE64) {
      doc.addImage(KOP_SURAT_BASE64, 'JPEG', kopX, kopY, kopW, kopH);
      return kopY + kopH + 3.5; // ~47 mm
    }
  } catch (e) {
    console.warn('Could not add official kop surat image to PDF:', e);
  }

  // Fallback to manual vector rendering if image is unavailable
  const leftX = 20;
  const rightX = 190;
  const logoX = 94.5;
  const logoY = 11;
  const logoSize = 21;

  // 1. Left: Indonesian Institution Header
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(0, 0, 0);
  doc.text("RUMAH QUR'AN ULUL AZMI", leftX, 17);

  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.text('Unit VI, Kibang Budi Jaya, Lambu Kibang', leftX, 22.5);
  doc.text('Tulang Bawang Barat 34388 Lampung', leftX, 27.5);
  doc.text('Telp. 0813 6748 7538', leftX, 32.5);

  // 2. Center: Logo
  try {
    if (LOGO_RQ_BASE64) {
      doc.addImage(LOGO_RQ_BASE64, 'JPEG', logoX, logoY, logoSize, logoSize);
    }
  } catch (e) {
    console.warn('Could not add logo image to PDF:', e);
  }

  // 3. Right: Arabic Header
  try {
    const arabicImg = getArabicHeaderDataURL();
    if (arabicImg) {
      doc.addImage(arabicImg, 'PNG', 128, 10, 62, 22);
    }
  } catch (e) {
    console.warn('Arabic header render notice:', e);
  }

  // 4. Horizontal Separator Line (Black double line)
  const lineY = 36;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.8);
  doc.line(leftX, lineY, rightX, lineY);

  doc.setLineWidth(0.25);
  doc.line(leftX, lineY + 1.2, rightX, lineY + 1.2);

  return lineY + 8;
}

/**
 * Validates that a LAB record has a valid reporting period before generating/exporting PDF.
 * Returns a localized Indonesian error message if invalid, or null if valid.
 */
export function validateLABPeriodForExport(lab?: Partial<LABRecord> | null): string | null {
  if (!lab) {
    return 'Data LAB kosong. Silakan pilih data laporan terlebih dahulu.';
  }
  const hasBulan = Boolean(String(lab.bulan ?? '').trim());
  const tahunNum = Number(lab.tahun);
  const hasTahun = Number.isFinite(tahunNum) && tahunNum > 0;
  if (!hasBulan || !hasTahun) {
    return 'Periode bulan dan tahun laporan belum ditentukan. Silakan pilih periode terlebih dahulu.';
  }
  return null;
}

/**
 * Formats the dynamic cover title lines based on the LAB period (`bulan` and `tahun`).
 * - Monthly: "REKAPITULASI KEUANGAN BULAN [BULAN]" / "TAHUN [TAHUN]"
 * - Multi-month range: "REKAPITULASI KEUANGAN BULAN [RENTANG]" / "TAHUN [TAHUN]"
 * - Annual: "REKAPITULASI KEUANGAN" / "TAHUN [TAHUN]"
 */
export function formatCoverPeriodLines(
  bulan: string | undefined | null,
  tahun: number | string | undefined | null
): { headingLine: string; yearLine: string } {
  const cleanBulan = String(bulan ?? '').trim();
  const cleanTahun = String(tahun ?? '').trim();

  if (!cleanTahun && !cleanBulan) {
    throw new Error(
      'Periode bulan dan tahun laporan belum ditentukan. Silakan pilih periode terlebih dahulu.'
    );
  }

  const isAnnual =
    !cleanBulan || /^(tahunan|annual|setahun|semua\s*bulan|all)$/i.test(cleanBulan);

  let headingLine: string;
  if (isAnnual) {
    headingLine = 'REKAPITULASI KEUANGAN';
  } else if (/^(bulan|periode)\s+/i.test(cleanBulan)) {
    headingLine = `REKAPITULASI KEUANGAN ${cleanBulan.toUpperCase()}`;
  } else {
    headingLine = `REKAPITULASI KEUANGAN BULAN ${cleanBulan.toUpperCase()}`;
  }

  const yearLine = cleanTahun ? `TAHUN ${cleanTahun.toUpperCase()}` : '';
  return { headingLine, yearLine };
}

/**
 * Draws Page 1: Official Cover / Sampul Laporan Keuangan on F4 Portrait (210mm x 330mm).
 * Minimalist, formal, crisp white background with double black/dark-gray frame,
 * official Rumah Qur'an Ulul Azmi logo, dynamic period title, 3-line vertical ornament,
 * and institutional identity + address at the bottom.
 */
function drawLABCoverPage(doc: jsPDF, lab: LABRecord): void {
  const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 330 mm
  const centerX = pageWidth / 2; // 105 mm

  // Clean pure white page background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, 'F');

  // Double proportional border frame (safe within print margins)
  const outerMargin = 13;
  const innerMargin = 15.5;
  doc.setDrawColor(26, 26, 26);
  doc.setLineWidth(0.75);
  doc.rect(
    outerMargin,
    outerMargin,
    pageWidth - outerMargin * 2,
    pageHeight - outerMargin * 2,
    'S'
  );
  doc.setLineWidth(0.3);
  doc.rect(
    innerMargin,
    innerMargin,
    pageWidth - innerMargin * 2,
    pageHeight - innerMargin * 2,
    'S'
  );

  // A. Official Logo (Top Center, proportional size, original emblem)
  const logoSize = 48; // mm
  const logoX = (pageWidth - logoSize) / 2;
  const logoY = 36;
  const coverLogoData = COVER_LOGO_RQ_BASE64 || LOGO_RQ_BASE64;
  try {
    if (coverLogoData) {
      doc.addImage(coverLogoData, 'JPEG', logoX, logoY, logoSize, logoSize);
    }
  } catch (e) {
    console.warn('Could not add cover logo image to PDF:', e);
  }

  // B. Dynamic Formal Report Title (directly below logo, centered, uppercase, bold Times)
  const { headingLine, yearLine } = formatCoverPeriodLines(lab.bulan, lab.tahun);
  const titleMaxWidth = pageWidth - innerMargin * 2 - 16; // 163 mm inside inner frame

  doc.setTextColor(17, 17, 17);
  doc.setFont('times', 'bold');
  doc.setFontSize(16);

  const wrappedHeading = doc.splitTextToSize(headingLine, titleMaxWidth);
  let titleY = logoY + logoSize + 18; // 102 mm
  wrappedHeading.forEach((line: string) => {
    doc.text(line, centerX, titleY, { align: 'center' });
    titleY += 7.5;
  });

  if (yearLine) {
    titleY += 1.5;
    doc.text(yearLine, centerX, titleY, { align: 'center' });
  }

  // C. Minimalist Center Ornament (three thin vertical lines, middle line slightly longer)
  const ornamentCenterY = 190;
  const sideHalfLen = 17; // 34 mm total length for outer two lines
  const midHalfLen = 24;  // 48 mm total length for center line
  const lineGap = 6.5;

  doc.setDrawColor(35, 35, 35);
  doc.setLineWidth(0.45);
  doc.line(
    centerX - lineGap,
    ornamentCenterY - sideHalfLen,
    centerX - lineGap,
    ornamentCenterY + sideHalfLen
  );
  doc.line(centerX, ornamentCenterY - midHalfLen, centerX, ornamentCenterY + midHalfLen);
  doc.line(
    centerX + lineGap,
    ornamentCenterY - sideHalfLen,
    centerX + lineGap,
    ornamentCenterY + sideHalfLen
  );

  // D. Institution Identity (Bottom Center inside inner border)
  const bottomAnchorY = 276;
  doc.setTextColor(17, 17, 17);
  doc.setFont('times', 'bold');
  doc.setFontSize(14);
  doc.text("RUMAH QUR'AN ULUL AZMI", centerX, bottomAnchorY, { align: 'center' });

  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  const addressText =
    'Unit 6, Kibang Budi Jaya RT 001/001 Lambu Kibang, Tulang Bawang Barat, Lampung';
  const wrappedAddress = doc.splitTextToSize(addressText, pageWidth - innerMargin * 2 - 20);
  let addrY = bottomAnchorY + 7.5;
  wrappedAddress.forEach((line: string) => {
    doc.text(line, centerX, addrY, { align: 'center' });
    addrY += 5.2;
  });
}

/**
 * ============================================================================
 * GENERATOR LAB (Laporan Anggaran Bulanan)
 * Halaman 1: Cover Resmi F4 | Halaman 2+: Isi Laporan Lengkap
 * ============================================================================
 */
export function generateLABPDFBlob(
  rawLab: LABRecord,
  transactions: TransaksiRecord[] = []
): { blob: Blob; url: string; filename: string } {
  if (!rawLab || (!String(rawLab.bulan ?? '').trim() && !Number(rawLab.tahun))) {
    throw new Error(
      'Periode bulan dan tahun laporan belum ditentukan. Silakan pilih periode terlebih dahulu.'
    );
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [210, 330],
  });

  // Calculate real totals directly from transactions to guarantee 100% mathematical accuracy
  const matchingTrx = (transactions || []).filter((t) => !t.idLAB || t.idLAB === rawLab.id);
  const sumMasuk = matchingTrx.reduce((acc, t) => acc + (Number(t.masuk) || 0), 0);
  const sumKeluar = matchingTrx.reduce((acc, t) => acc + (Number(t.keluar) || 0), 0);
  const saldoAwal = Number(rawLab.saldoAwal) || 0;
  const computedSaldoAkhir = saldoAwal + sumMasuk - sumKeluar;

  const lab: LABRecord = {
    ...rawLab,
    totalMasuk: sumMasuk,
    totalKeluar: sumKeluar,
    saldoAkhir: computedSaldoAkhir,
    trxCount: matchingTrx.length,
  };

  const kota = lab.kota || 'Kibang Budi Jaya';
  const tglSurat = formatFullDate(lab.tanggal) || `${lab.bulan} ${lab.tahun}`;
  const ketuaName = (lab.ketuaRQ || 'AL MUTAQIN').toUpperCase();
  const bendaharaName = (lab.bendaharaRQ || 'HAMMAD').toUpperCase();

  // --------------------------------------------------------------------------
  // HALAMAN 1: Cover / Sampul Laporan Keuangan Resmi
  // --------------------------------------------------------------------------
  drawLABCoverPage(doc, lab);

  // --------------------------------------------------------------------------
  // HALAMAN 2: Surat Pengantar Laporan Rekapitulasi Keuangan
  // --------------------------------------------------------------------------
  doc.addPage();
  let y = drawOfficialKopSurat(doc);

  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(0, 0, 0);

  // Metadata surat
  doc.text(`Nomor : ${lab.nomor || '125/YUA/RQ/VIII/2025'}`, 20, y);
  y += 5.5;
  doc.text('Lamp. : 1 bundel', 20, y);
  y += 5.5;
  doc.text('Perihal : Laporan Rekapitulasi Keuangan', 20, y);
  y += 11;

  // Tujuan surat
  doc.text('KepadaYkh.', 20, y);
  y += 5.5;
  doc.setFont('times', 'bold');
  doc.text('Ketua Yayasan Misykatul Ummah', 20, y);
  y += 5.5;
  doc.setFont('times', 'normal');
  doc.text('Di Tempat', 20, y);
  y += 12;

  // Salam Pembuka & Isi Surat
  doc.setFont('times', 'bolditalic');
  doc.text('Assalamualaikum Warahmatullahi Wabarakatuh', 20, y);
  y += 6.5;

  doc.setFont('times', 'normal');
  const paragraf1 =
    "Alhamdulillah, segala puji bagi Allah Subhanahu wata'ala. Sholawat dan salam semoga tetap tercurah limpahkan kepada Nabi Muhammad Shallallahu 'alaihi wasallam.";
  const splitP1 = doc.splitTextToSize(paragraf1, 170);
  doc.text(splitP1, 20, y);
  y += splitP1.length * 5.2 + 2;

  const paragraf2 = `Bersama ini kami sampaikan kepada ketua Yayasan Misykatul Ummah, sirkulasi keuangan Rumah Qur’an Ulul Azmi selama bulan ${lab.bulan} ${lab.tahun}. Adapun rinciannya sebagai berikut;`;
  const splitP2 = doc.splitTextToSize(paragraf2, 170);
  doc.text(splitP2, 20, y);
  y += splitP2.length * 5.2 + 2;

  // Poin-poin lampiran
  doc.text(`1.  Rekapitulasi keuangan bulan ${lab.bulan} ${lab.tahun} (terlampir)`, 25, y);
  y += 5.5;
  doc.text(`2.  Laporan jumlah pemasukan dan pengeluaran bulan ${lab.bulan} ${lab.tahun} (terlampir)`, 25, y);
  y += 5.5;
  doc.text('3.  Bukti pemasukan dan pengeluaran (terlampir)', 25, y);
  y += 8;

  // Penutup
  const paragraf3 =
    'Demikian laporan yang kami buat, atas perhatiannya kami ucapkan Jazakumullah Khoiron.';
  doc.text(paragraf3, 20, y);
  y += 6;

  doc.setFont('times', 'bolditalic');
  doc.text('Wassalamualaikum Warahmatullahi Wabarakatuh', 20, y);
  y += 24;

  // Tanda Tangan Halaman 1
  // Tanggal di atas kolom kanan
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.text(`${kota}, ${tglSurat}`, 155, y, { align: 'center' });
  y += 8;

  doc.text('Mengetahui,', 105, y, { align: 'center' });
  y += 7;

  // Dua kolom tanda tangan
  const colLeft = 55;
  const colRight = 155;

  doc.text("Ketua Rumah Qur'an", colLeft, y, { align: 'center' });
  doc.text("Bendahara Rumah Qur'an", colRight, y, { align: 'center' });

  y += 26; // Ruang tanda tangan

  doc.setFont('times', 'bold');
  doc.text(ketuaName, colLeft, y, { align: 'center' });
  // Underline
  const ketuaWidth = doc.getTextWidth(ketuaName);
  doc.setLineWidth(0.3);
  doc.line(colLeft - ketuaWidth / 2, y + 1, colLeft + ketuaWidth / 2, y + 1);

  doc.text(bendaharaName, colRight, y, { align: 'center' });
  const bendaharaWidth = doc.getTextWidth(bendaharaName);
  doc.line(colRight - bendaharaWidth / 2, y + 1, colRight + bendaharaWidth / 2, y + 1);

  // --------------------------------------------------------------------------
  // HALAMAN 2: Rekapitulasi Keuangan Bulan [Bulan] [Tahun]
  // --------------------------------------------------------------------------
  doc.addPage();
  y = drawOfficialKopSurat(doc);

  // Judul Tabel Halaman 2
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text(`REKAPITULASI KEUANGAN BULAN ${(lab.bulan || '').toUpperCase()} ${lab.tahun}`, 105, y, {
    align: 'center',
  });
  y += 5.5;
  doc.text("RUMAH QUR'AN ULUL AZMI", 105, y, { align: 'center' });
  y += 7;

  doc.setFont('times', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Bulan : ${lab.bulan} ${lab.tahun}`, 20, y);
  y += 3;

  // Definisi Kolom Tabel Rekapitulasi
  // Total width: 170mm (from 20 to 190)
  const cols = [20, 42, 51, 114, 140, 166, 190];
  const rowH = 6;

  const drawRekapTableHeader = (topY: number): number => {
    doc.setFillColor(255, 255, 255);
    doc.rect(cols[0], topY, cols[6] - cols[0], rowH + 1, 'S');

    doc.setFont('times', 'bold');
    doc.setFontSize(8.5);
    doc.text('Hari/Tgl', (cols[0] + cols[1]) / 2, topY + 4.5, { align: 'center' });
    doc.text('No', (cols[1] + cols[2]) / 2, topY + 4.5, { align: 'center' });
    doc.text('Keterangan', (cols[2] + cols[3]) / 2, topY + 4.5, { align: 'center' });
    doc.text('Masuk', (cols[3] + cols[4]) / 2, topY + 4.5, { align: 'center' });
    doc.text('Keluar', (cols[4] + cols[5]) / 2, topY + 4.5, { align: 'center' });
    doc.text('Saldo', (cols[5] + cols[6]) / 2, topY + 4.5, { align: 'center' });

    for (let i = 1; i < cols.length - 1; i++) {
      doc.line(cols[i], topY, cols[i], topY + rowH + 1);
    }
    return topY + rowH + 1;
  };

  // Header Tabel
  y = drawRekapTableHeader(y);

  // Baris 0: Saldo Awal Kas
  const runningSaldoInit = Number(lab.saldoAwal) || 0;
  doc.setFont('times', 'normal');
  doc.setFontSize(8);
  doc.rect(cols[0], y, cols[6] - cols[0], rowH, 'S');
  for (let i = 1; i < cols.length - 1; i++) {
    doc.line(cols[i], y, cols[i], y + rowH);
  }
  doc.text(`Saldo Awal ${lab.bulan} ${lab.tahun}`, cols[2] + 2, y + 4.2);
  doc.text(formatCurrency(runningSaldoInit, true), cols[4] - 2, y + 4.2, { align: 'right' });
  doc.text(formatCurrency(runningSaldoInit, true), cols[6] - 2, y + 4.2, { align: 'right' });
  y += rowH;

  // Baris-baris Transaksi (mendukung penggabungan baris Rekapitulasi tanpa merusak transaksi asli)
  const sortedTrx = [...matchingTrx].sort((a, b) =>
    (a.tanggal || '').localeCompare(b.tanggal || '')
  );
  const hasMergeGroups = Array.isArray(rawLab.rekapMergeGroups) && rawLab.rekapMergeGroups.length > 0;
  const rekapRows = buildMergedRekapRows(sortedTrx, rawLab.rekapMergeGroups || [], saldoAwal);

  rekapRows.forEach((row) => {
    // Check if page overflow
    if (y > 270) {
      doc.addPage();
      y = drawOfficialKopSurat(doc) + 2;
      y = drawRekapTableHeader(y);
      doc.setFont('times', 'normal');
      doc.setFontSize(8);
    }

    const masuk = Number(row.masuk) || 0;
    const keluar = Number(row.keluar) || 0;

    doc.rect(cols[0], y, cols[6] - cols[0], rowH, 'S');
    for (let i = 1; i < cols.length - 1; i++) {
      doc.line(cols[i], y, cols[i], y + rowH);
    }

    const tglDisplay = row.tanggalDisplay || '-';
    doc.setFont('times', 'normal');
    doc.setFontSize(tglDisplay.length > 11 ? 7.2 : 8);
    doc.text(tglDisplay, (cols[0] + cols[1]) / 2, y + 4.2, { align: 'center' });
    doc.setFontSize(8);
    doc.text(String(row.no), (cols[1] + cols[2]) / 2, y + 4.2, { align: 'center' });

    // Truncate keterangan if too long
    const ket = doc.splitTextToSize(row.keterangan || '-', cols[3] - cols[2] - 3);
    doc.text(ket[0] || '-', cols[2] + 2, y + 4.2);

    if (masuk > 0) {
      doc.text(formatCurrency(masuk, true), cols[4] - 2, y + 4.2, { align: 'right' });
    }
    if (keluar > 0) {
      doc.text(formatCurrency(keluar, true), cols[5] - 2, y + 4.2, { align: 'right' });
    }
    doc.text(formatCurrency(row.runningSaldo, true), cols[6] - 2, y + 4.2, { align: 'right' });

    y += rowH;
  });

  // Baris SALDO AKHIR
  doc.setFont('times', 'bold');
  doc.rect(cols[0], y, cols[6] - cols[0], rowH + 1, 'S');
  doc.line(cols[5], y, cols[5], y + rowH + 1);
  doc.text('SALDO AKHIR', (cols[0] + cols[5]) / 2, y + 4.8, { align: 'center' });
  doc.text(formatCurrency(lab.saldoAkhir, true), cols[6] - 2, y + 4.8, { align: 'right' });
  y += rowH + 8;

  // Tanda Tangan Halaman 2
  if (y > 275) {
    doc.addPage();
    y = drawOfficialKopSurat(doc) + 15;
  }
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.text(`${kota}, ${tglSurat}`, 155, y, { align: 'center' });
  y += 7;

  doc.text('Mengetahui,', 105, y, { align: 'center' });
  y += 7;

  doc.text("Ketua Rumah Qur'an", colLeft, y, { align: 'center' });
  doc.text("Bendahara Rumah Qur'an", colRight, y, { align: 'center' });
  y += 26;

  doc.setFont('times', 'bold');
  doc.text(ketuaName, colLeft, y, { align: 'center' });
  doc.line(colLeft - ketuaWidth / 2, y + 1, colLeft + ketuaWidth / 2, y + 1);

  doc.text(bendaharaName, colRight, y, { align: 'center' });
  doc.line(colRight - bendaharaWidth / 2, y + 1, colRight + bendaharaWidth / 2, y + 1);

  // --------------------------------------------------------------------------
  // HALAMAN 3: Laporan Jumlah Pemasukan dan Pengeluaran
  // --------------------------------------------------------------------------
  doc.addPage();
  y = drawOfficialKopSurat(doc);

  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text('LAPORAN JUMLAH PEMASUKAN DAN PENGELUARAN', 105, y, { align: 'center' });
  y += 5.5;
  doc.text(`BULAN ${(lab.bulan || '').toUpperCase()} ${lab.tahun}`, 105, y, { align: 'center' });
  y += 10;

  // Tabel Rekap Sederhana 4 Kolom
  // Total width: 146mm (from 32 to 178)
  const sumCols = [32, 45, 88, 133, 178];
  const sumRowH = 8;

  // Header
  doc.rect(sumCols[0], y, sumCols[4] - sumCols[0], sumRowH, 'S');
  for (let i = 1; i < sumCols.length - 1; i++) {
    doc.line(sumCols[i], y, sumCols[i], y + sumRowH);
  }

  doc.setFont('times', 'bold');
  doc.setFontSize(9.5);
  doc.text('No', (sumCols[0] + sumCols[1]) / 2, y + 5.5, { align: 'center' });
  doc.text('Bulan', (sumCols[1] + sumCols[2]) / 2, y + 5.5, { align: 'center' });
  doc.text('Pemasukan', (sumCols[2] + sumCols[3]) / 2, y + 5.5, { align: 'center' });
  doc.text('Pengeluaran', (sumCols[3] + sumCols[4]) / 2, y + 5.5, { align: 'center' });
  y += sumRowH;

  // Data row
  doc.rect(sumCols[0], y, sumCols[4] - sumCols[0], sumRowH, 'S');
  for (let i = 1; i < sumCols.length - 1; i++) {
    doc.line(sumCols[i], y, sumCols[i], y + sumRowH);
  }

  const grandTotalMasuk = (Number(lab.saldoAwal) || 0) + (Number(lab.totalMasuk) || 0);

  doc.setFont('times', 'normal');
  doc.text('1', (sumCols[0] + sumCols[1]) / 2, y + 5.5, { align: 'center' });
  doc.text(`${lab.bulan} ${lab.tahun}`, sumCols[1] + 3, y + 5.5);
  doc.text(formatCurrency(grandTotalMasuk, true), sumCols[3] - 3, y + 5.5, { align: 'right' });
  doc.text(formatCurrency(lab.totalKeluar, true), sumCols[4] - 3, y + 5.5, { align: 'right' });
  y += sumRowH + 8;

  // Rumus Saldo Akhir di bawah tabel
  doc.setFont('times', 'bold');
  doc.setFontSize(9.5);
  const formulaStr = `Saldo akhir = ${formatCurrency(grandTotalMasuk, true)} – ${formatCurrency(lab.totalKeluar, true)} = ${formatCurrency(lab.saldoAkhir, true)}`;
  doc.text(formulaStr, 32, y);
  y += 24;

  // Tanda Tangan Halaman 3
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.text(`${kota}, ${tglSurat}`, 155, y, { align: 'center' });
  y += 7;

  doc.text('Mengetahui,', 105, y, { align: 'center' });
  y += 7;

  doc.text("Ketua Rumah Qur'an", colLeft, y, { align: 'center' });
  doc.text("Bendahara Rumah Qur'an", colRight, y, { align: 'center' });
  y += 26;

  doc.setFont('times', 'bold');
  doc.text(ketuaName, colLeft, y, { align: 'center' });
  doc.line(colLeft - ketuaWidth / 2, y + 1, colLeft + ketuaWidth / 2, y + 1);

  doc.text(bendaharaName, colRight, y, { align: 'center' });
  doc.line(colRight - bendaharaWidth / 2, y + 1, colRight + bendaharaWidth / 2, y + 1);

  // --------------------------------------------------------------------------
  // HALAMAN PEMBATAS: BUKTI TRANSAKSI Pemasukan dan Pengeluaran (Tanpa Kop)
  // --------------------------------------------------------------------------
  doc.addPage();
  const centerY = 158;

  doc.setFont('times', 'bold');
  doc.setFontSize(24);
  doc.setTextColor(0, 0, 0);
  doc.text('BUKTI TRANSAKSI', 105, centerY, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.setFontSize(17);
  doc.text('Pemasukan dan Pengeluaran', 105, centerY + 11, { align: 'center' });

  // --------------------------------------------------------------------------
  // HALAMAN BERIKUTNYA: Frame Menempelkan Kuitansi (Multi-Orientasi, 3-4 / Halaman)
  // - Pengeluaran / uang keluar: 14,5 cm x 10,5 cm (145x105mm atau 105x145mm)
  // - Pemasukan / uang masuk: 17 cm x 7,5 cm (170x75mm atau 75x170mm)
  // --------------------------------------------------------------------------
  const frameSpecs =
    hasMergeGroups && rawLab.mergeBuktiTransaksi !== false
      ? buildReceiptFrameSpecsFromRekapRows(rekapRows)
      : buildReceiptFrameSpecs(sortedTrx);
  const pageWidth = doc.internal.pageSize.getWidth();
  const plannedPages = planReceiptPages(frameSpecs, pageWidth, doc.internal.pageSize.getHeight());

  const drawReceiptPageHeader = (compact: boolean) => {
    doc.setTextColor(0, 0, 0);
    doc.setDrawColor(0, 0, 0);
    if (compact) {
      doc.setFont('times', 'bold');
      doc.setFontSize(7.5);
      doc.text(
        `LAMPIRAN BUKTI TRANSAKSI — ${(lab.bulan || '').toUpperCase()} ${lab.tahun} • RUMAH QUR'AN ULUL AZMI`,
        pageWidth / 2,
        3.8,
        { align: 'center' }
      );
      return;
    }
    doc.setFont('times', 'bold');
    doc.setFontSize(10);
    doc.text(
      `LAMPIRAN BUKTI TRANSAKSI — BULAN ${(lab.bulan || '').toUpperCase()} ${lab.tahun}`,
      pageWidth / 2,
      13.5,
      { align: 'center' }
    );
    doc.setFont('times', 'normal');
    doc.setFontSize(8.5);
    doc.text("RUMAH QUR'AN ULUL AZMI", pageWidth / 2, 17.8, { align: 'center' });
    doc.setLineWidth(0.35);
    doc.line(20, 20, pageWidth - 20, 20);
  };

  if (plannedPages.length === 0) {
    doc.addPage();
    drawReceiptPageHeader(false);
    doc.setFont('times', 'italic');
    doc.setFontSize(10.5);
    doc.setTextColor(90, 90, 90);
    doc.text(
      'Belum ada transaksi pemasukan atau pengeluaran yang tercatat pada bulan ini.',
      pageWidth / 2,
      46,
      { align: 'center' }
    );
    doc.setTextColor(0, 0, 0);
  } else {
    plannedPages.forEach((pPage) => {
      doc.addPage();
      drawReceiptPageHeader(pPage.compactHeader);

      pPage.placements.forEach((item) => {
        const { spec } = item;
        const jenisText =
          spec.jenis === 'masuk' ? 'Pemasukan / Uang Masuk' : 'Pengeluaran / Uang Keluar';
        const shortJenis = spec.jenis === 'masuk' ? 'MASUK' : 'KELUAR';
        const orientLabel =
          item.orientation === 'portrait' ? 'Menghadap Atas-Bawah' : 'Miring Kanan-Kiri';

        let tglDisplay = spec.tanggal;
        try {
          if (/^\d{4}-\d{2}-\d{2}$/.test(spec.tanggal)) {
            const parts = spec.tanggal.split('-');
            tglDisplay = `${parts[2]}/${parts[1]}/${parts[0]}`;
          }
        } catch {}

        doc.setTextColor(0, 0, 0);
        if (item.labelPlacement === 'right') {
          // Compact side metadata block next to 145mm frame
          doc.setFont('times', 'bold');
          doc.setFontSize(9);
          doc.text(`No. ${spec.no} (${shortJenis})`, item.labelX, item.labelY);
          doc.setFont('times', 'normal');
          doc.setFontSize(8);
          doc.text(tglDisplay, item.labelX, item.labelY + 4.5);
          doc.setFont('times', 'bold');
          doc.setFontSize(8.5);
          doc.text(formatCurrency(spec.nominal, false), item.labelX, item.labelY + 9);
          doc.setFont('times', 'normal');
          doc.setFontSize(7.5);
          const wrappedKet = doc.splitTextToSize(spec.keterangan || '-', item.labelMaxWidth);
          doc.text(wrappedKet.slice(0, 5), item.labelX, item.labelY + 13.5);
        } else if (item.orientation === 'portrait') {
          // 2-line compact header for narrow 75mm / 105mm portrait frames
          doc.setFont('times', 'bold');
          doc.setFontSize(8);
          doc.text(
            `No. ${spec.no} | ${tglDisplay} | ${shortJenis}`,
            item.labelX,
            item.labelY
          );
          doc.setFont('times', 'normal');
          doc.setFontSize(7.5);
          const line2Prefix = `${formatCurrency(spec.nominal, false)} — `;
          const availW = Math.max(15, item.labelMaxWidth);
          const line2 = doc.splitTextToSize(`${line2Prefix}${spec.keterangan || '-'}`, availW);
          doc.text(line2[0] || '-', item.labelX, item.labelY + 3.8);
        } else {
          // Single-line header above wide landscape frame (145mm / 170mm)
          doc.setFont('times', 'bold');
          doc.setFontSize(8);
          const prefixText = `No. ${spec.no} | ${tglDisplay} | ${shortJenis} | ${formatCurrency(spec.nominal, false)} — `;
          const prefixWidth = doc.getTextWidth(prefixText);
          const availKetWidth = Math.max(20, item.labelMaxWidth - prefixWidth);
          const ketLines = doc.splitTextToSize(spec.keterangan || '-', availKetWidth);

          doc.text(prefixText, item.labelX, item.labelY);
          doc.setFont('times', 'normal');
          doc.text(ketLines[0] || '-', item.labelX + prefixWidth, item.labelY);
        }

        // Exact physical frame rectangle
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.4);
        doc.rect(item.x, item.y, item.w, item.h, 'S');

        // Subtle centered guide text inside box
        const centerX = item.x + item.w / 2;
        const centerYBox = item.y + item.h / 2;
        doc.setFont('times', 'normal');
        doc.setFontSize(item.w < 90 ? 7.5 : 8.5);
        doc.setTextColor(150, 150, 150);
        const guideTitle =
          item.w < 90
            ? `Kuitansi ${shortJenis} No. ${spec.no}`
            : `Tempelkan Kuitansi ${jenisText} No. ${spec.no}`;
        doc.text(guideTitle, centerX, centerYBox - 2.5, { align: 'center' });
        doc.setFontSize(item.w < 90 ? 6.8 : 7.5);
        doc.text(
          `(${spec.dimensionLabel})`,
          centerX,
          centerYBox + 2.5,
          { align: 'center' }
        );
        doc.text(
          `[${orientLabel}]`,
          centerX,
          centerYBox + 7,
          { align: 'center' }
        );
        doc.setTextColor(0, 0, 0);
      });
    });
  }

  const blob = doc.output('blob');
  const url =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(blob)
      : '';
  const filename = buildPDFFilename('LAB', lab.bulan, lab.tahun);
  return { blob, url, filename };
}

/**
 * ============================================================================
 * GENERATOR RAB (Rencana Anggaran Biaya)
 * 2 Halaman Persis Sesuai Lampiran RAB_RQ_e82518b1.pdf
 * ============================================================================
 */
export function generateRABPDFBlob(rab: RABRecord): { blob: Blob; url: string; filename: string } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [210, 330],
  });

  const kota = rab.kota || 'Kibang Budi Jaya';
  const tglSurat = formatFullDate(rab.tanggal) || `${rab.bulan} ${rab.tahun}`;
  const ketuaRQName = (rab.ketuaRQ || 'AL MUTAQIN').toUpperCase();
  const bendaharaRQName = (rab.bendaharaRQ || 'HAMIDAH FAUZIYAH').toUpperCase();
  const ketuaYayasanName = (rab.ketuaYayasan || 'SURYADI').toUpperCase();

  // --------------------------------------------------------------------------
  // HALAMAN 1: Surat Permohonan RAB
  // --------------------------------------------------------------------------
  let y = drawOfficialKopSurat(doc);

  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(0, 0, 0);

  // Metadata Surat
  doc.text(`Nomor : ${rab.nomor || '0/YMU/RQ/XI/2026'}`, 20, y);
  y += 5.5;
  doc.text('Lamp. : -', 20, y);
  y += 5.5;
  doc.text('Perihal : ', 20, y);
  doc.setFont('times', 'bold');
  doc.text('Permohonan', 37, y);
  y += 11;

  // Tujuan Surat
  doc.setFont('times', 'normal');
  doc.text('KepadaYkh.', 20, y);
  y += 5.5;
  doc.setFont('times', 'bold');
  doc.text('Ketua Yayasan Misykatul Ummah', 20, y);
  y += 5.5;
  doc.setFont('times', 'normal');
  doc.text('Di Tempat', 20, y);
  y += 12;

  // Salam Pembuka & Isi Surat
  doc.setFont('times', 'bolditalic');
  doc.text('Assalamualaikum Warahmatullahi Wabarakatuh', 20, y);
  y += 6.5;

  doc.setFont('times', 'normal');
  const paragraf1 =
    "Alhamdulillah, segala puji bagi Allah Subhanahu wata'ala. Sholawat dan salam semoga tetap tercurah limpahkan kepada Nabi Muhammad Shallallahu 'alaihi wasallam.";
  const splitP1 = doc.splitTextToSize(paragraf1, 170);
  doc.text(splitP1, 20, y);
  y += splitP1.length * 5.2 + 2;

  const paragraf2 =
    "Untuk menunjang sarana prasarana dan kegiatan belajar mengajar di Rumah Qur'an Ulul Azmi pada setiap bulannya, maka dengan ini kami mengajukan Rencana Anggaran Biaya oprasional Rumah Qur'an. Adapun rincian Rencana Anggaran Biaya terlampir.";
  const splitP2 = doc.splitTextToSize(paragraf2, 170);
  doc.text(splitP2, 20, y);
  y += splitP2.length * 5.2 + 2;

  const paragraf3 =
    'Demikian surat permohonan ini yang kami buat, mohon kiranya agar diterima dan ditindaklanjuti. Atas perhatiannya kami ucapkan Jazakumullah Khoiron';
  const splitP3 = doc.splitTextToSize(paragraf3, 170);
  doc.text(splitP3, 20, y);
  y += splitP3.length * 5.2 + 2;

  doc.setFont('times', 'bolditalic');
  doc.text('Wassalamualaikum Warahmatullahi Wabarakatuh.', 20, y);
  y += 18;

  // Tanggal Surat
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.text(`${kota}, ${tglSurat}`, 155, y, { align: 'center' });
  y += 8;

  // Mengetahui
  doc.text('Mengetahui,', 105, y, { align: 'center' });
  y += 7;

  // Dua kolom (Ketua RQ & Bendahara RQ)
  const colLeft = 55;
  const colRight = 155;

  doc.text("Ketua RQ Ulul Azmi", colLeft, y, { align: 'center' });
  doc.text("Bendahara RQ Ulul Azmi", colRight, y, { align: 'center' });
  y += 24;

  doc.setFont('times', 'bold');
  doc.text(ketuaRQName, colLeft, y, { align: 'center' });
  const ketuaRQWidth = doc.getTextWidth(ketuaRQName);
  doc.setLineWidth(0.3);
  doc.line(colLeft - ketuaRQWidth / 2, y + 1, colLeft + ketuaRQWidth / 2, y + 1);

  doc.text(bendaharaRQName, colRight, y, { align: 'center' });
  const bendaharaRQWidth = doc.getTextWidth(bendaharaRQName);
  doc.line(colRight - bendaharaRQWidth / 2, y + 1, colRight + bendaharaWidth(bendaharaRQName) / 2, y + 1);

  y += 10;

  // Baris Menyetujui (Ketua Yayasan di tengah bawah)
  doc.setFont('times', 'normal');
  doc.text('Yang menyetujui,', 105, y, { align: 'center' });
  y += 5.5;
  doc.text('Ketua Yayasan Misykatul Ummah', 105, y, { align: 'center' });
  y += 24;

  doc.setFont('times', 'bold');
  doc.text(ketuaYayasanName, 105, y, { align: 'center' });
  const yayasanWidth = doc.getTextWidth(ketuaYayasanName);
  doc.line(105 - yayasanWidth / 2, y + 1, 105 + yayasanWidth / 2, y + 1);

  // Helper inside scope
  function bendaharaWidth(name: string) {
    return doc.getTextWidth(name);
  }

  // --------------------------------------------------------------------------
  // HALAMAN 2: Lampiran Rencana Anggaran Biaya
  // --------------------------------------------------------------------------
  doc.addPage();
  y = 25; // Sesuai lampiran tidak ada kop surat di halaman 2 lampiran RAB

  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text('Lampiran', 35, y);
  y += 10;

  doc.setFont('times', 'bold');
  doc.text('I.       Rencana Anggaran Biaya', 35, y);
  y += 4;

  // Tabel 3 Kolom
  // Total width: 135mm (from 35 to 170)
  const rabCols = [35, 48, 125, 170];
  const rabRowH = 7.5;

  // Header
  doc.rect(rabCols[0], y, rabCols[3] - rabCols[0], rabRowH, 'S');
  for (let i = 1; i < rabCols.length - 1; i++) {
    doc.line(rabCols[i], y, rabCols[i], y + rabRowH);
  }

  doc.setFont('times', 'bold');
  doc.setFontSize(9.5);
  doc.text('No', (rabCols[0] + rabCols[1]) / 2, y + 5.2, { align: 'center' });
  doc.text('Rincian Kebutuhan', (rabCols[1] + rabCols[2]) / 2, y + 5.2, { align: 'center' });
  doc.text('Jumlah', (rabCols[2] + rabCols[3]) / 2, y + 5.2, { align: 'center' });
  y += rabRowH;

  // Item Rows
  doc.setFont('times', 'normal');
  doc.setFontSize(9);

  let totalRAB = 0;
  rab.items.forEach((item, idx) => {
    if (y > 300) {
      doc.addPage();
      y = 25;
      doc.rect(rabCols[0], y, rabCols[3] - rabCols[0], rabRowH, 'S');
      for (let i = 1; i < rabCols.length - 1; i++) {
        doc.line(rabCols[i], y, rabCols[i], y + rabRowH);
      }
      doc.setFont('times', 'bold');
      doc.setFontSize(9.5);
      doc.text('No', (rabCols[0] + rabCols[1]) / 2, y + 5.2, { align: 'center' });
      doc.text('Rincian Kebutuhan', (rabCols[1] + rabCols[2]) / 2, y + 5.2, { align: 'center' });
      doc.text('Jumlah', (rabCols[2] + rabCols[3]) / 2, y + 5.2, { align: 'center' });
      y += rabRowH;
      doc.setFont('times', 'normal');
      doc.setFontSize(9);
    }

    const jml = Number(item.jumlah) || 0;
    totalRAB += jml;

    doc.rect(rabCols[0], y, rabCols[3] - rabCols[0], rabRowH, 'S');
    for (let i = 1; i < rabCols.length - 1; i++) {
      doc.line(rabCols[i], y, rabCols[i], y + rabRowH);
    }

    doc.text(String(idx + 1), (rabCols[0] + rabCols[1]) / 2, y + 5.2, { align: 'center' });
    const fittedRincian = doc.splitTextToSize(item.rincian || '-', rabCols[2] - rabCols[1] - 5);
    doc.text(fittedRincian[0] || '-', rabCols[1] + 3, y + 5.2);
    doc.text(formatCurrency(jml, false), rabCols[2] + 3, y + 5.2);

    y += rabRowH;
  });

  // Total Row
  doc.setFont('times', 'bold');
  doc.rect(rabCols[0], y, rabCols[3] - rabCols[0], rabRowH, 'S');
  doc.line(rabCols[2], y, rabCols[2], y + rabRowH);

  doc.text('Jumlah Total', (rabCols[0] + rabCols[2]) / 2, y + 5.2, { align: 'center' });
  doc.text(formatCurrency(totalRAB || rab.total, false), rabCols[2] + 3, y + 5.2);

  const blob = doc.output('blob');
  const url =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(blob)
      : '';
  const filename = buildPDFFilename('RAB', rab.bulan, rab.tahun);
  return { blob, url, filename };
}
