import React, { useState, useMemo, useRef, useEffect } from 'react';
import { LABRecord, RABRecord, RekapMergeGroup, TransaksiRecord } from '../types';
import {
  formatRupiah,
  formatTanggalIndonesia,
  computeLABRecord,
} from '../utils/formatters';
import {
  generateLABPDFBlob,
  generateRABPDFBlob,
  downloadPDFFile,
  openPDFFile,
  validateLABPeriodForExport,
} from '../services/pdfGenerator';
import {
  generateTransaksiExcelBlob,
  downloadExcelFile,
  EXCEL_MIME_TYPE,
} from '../services/excelGenerator';
import {
  RefreshCw,
  ExternalLink,
  Download,
  Trash2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Search,
  Filter,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  MessageCircle,
  Layers,
  FileSpreadsheet,
} from 'lucide-react';
import { WhatsAppShareModal, WhatsAppSharePayload } from './WhatsAppShareModal';
import { GabungRekapModal } from './GabungRekapModal';
import {
  buildWhatsAppSummaryMessage,
  buildTransaksiExcelWhatsAppMessage,
} from '../utils/whatsapp';
import {
  buildMergedRekapRows,
  groupAndDecorateRiwayatTransactions,
} from '../utils/rekapMerge';
import { sortRecordsByPeriodDesc } from '../utils/rekapTag';

interface TabRiwayatProps {
  labList: LABRecord[];
  rabList: RABRecord[];
  transaksiList: TransaksiRecord[];
  onRefresh: () => Promise<void>;
  isRefreshing: boolean;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRequestDeleteLAB: (lab: LABRecord) => void;
  onRequestDeleteRAB: (rab: RABRecord) => void;
  onEditTransaksi?: (trx: TransaksiRecord) => void;
  onRequestDeleteTransaksi?: (trx: TransaksiRecord) => void;
  onEditTanggalLAB?: (lab: LABRecord) => void;
  onEditTanggalRAB?: (rab: RABRecord) => void;
  onEditRAB?: (rab: RABRecord) => void;
  onEditSaldoAwalLAB?: (lab: LABRecord) => void;
  onUpdateLABRekapMerge?: (
    updatedLab: LABRecord,
    groups: RekapMergeGroup[],
    mergeBuktiTransaksi: boolean
  ) => Promise<void>;
}

export const TabRiwayat: React.FC<TabRiwayatProps> = ({
  labList,
  rabList,
  transaksiList,
  onRefresh,
  isRefreshing,
  onNotify,
  onRequestDeleteLAB,
  onRequestDeleteRAB,
  onEditTransaksi,
  onRequestDeleteTransaksi,
  onEditTanggalLAB,
  onEditTanggalRAB,
  onEditRAB,
  onEditSaldoAwalLAB,
  onUpdateLABRekapMerge,
}) => {
  // Segment: 'transaksi' (Default so user sees all transaction history immediately), 'lab', 'rab'
  const [activeSegment, setActiveSegment] = useState<'transaksi' | 'lab' | 'rab'>('transaksi');
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [mergingLabId, setMergingLabId] = useState<string | null>(null);
  const [whatsappShare, setWhatsappShare] = useState<WhatsAppSharePayload | null>(null);
  const createdUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      createdUrlsRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      });
      createdUrlsRef.current = [];
    };
  }, []);

  // Filters for Transaksi segment
  const [searchQuery, setSearchQuery] = useState('');
  const [filterLabId, setFilterLabId] = useState<string>('all');
  const [filterType, setFilterType] = useState<'all' | 'masuk' | 'keluar'>('all');

  const toggleExpand = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  // Dynamically computed LABs sorted newest-first where totals match transactions 100%
  const computedLabs = useMemo(() => {
    const sorted = sortRecordsByPeriodDesc(labList);
    return sorted.map((l) => computeLABRecord(l, transaksiList));
  }, [labList, transaksiList]);

  const sortedRabs = useMemo(() => sortRecordsByPeriodDesc(rabList), [rabList]);

  // Filtered transactions for the 'transaksi' view
  const filteredTransactions = useMemo(() => {
    return transaksiList.filter((t) => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesKet = (t.keterangan || '').toLowerCase().includes(q);
        const matchesTag = (t.tag || '').toLowerCase().includes(q);
        const matchesDate = (t.tanggal || '').includes(q);
        if (!matchesKet && !matchesTag && !matchesDate) return false;
      }
      // 2. Filter LAB
      if (filterLabId !== 'all' && t.idLAB !== filterLabId) {
        return false;
      }
      // 3. Filter Type
      if (filterType === 'masuk' && !(Number(t.masuk) > 0)) {
        return false;
      }
      if (filterType === 'keluar' && !(Number(t.keluar) > 0)) {
        return false;
      }
      return true;
    });
  }, [transaksiList, searchQuery, filterLabId, filterType]);

  // Group merged transactions adjacent to each other (earlier date on top) with distinct color indicators
  const decoratedTransactions = useMemo(() => {
    return groupAndDecorateRiwayatTransactions(filteredTransactions, labList, transaksiList);
  }, [filteredTransactions, labList, transaksiList]);

  // Aggregate sums for filtered transactions
  const trxSummary = useMemo(() => {
    const totalMasuk = filteredTransactions.reduce((acc, t) => acc + (Number(t.masuk) || 0), 0);
    const totalKeluar = filteredTransactions.reduce((acc, t) => acc + (Number(t.keluar) || 0), 0);
    const selisih = totalMasuk - totalKeluar;
    return { totalMasuk, totalKeluar, selisih };
  }, [filteredTransactions]);

  const handleGeneratePDF = (
    type: 'RAB' | 'LAB',
    id: string,
    mode: 'download' | 'open' | 'whatsapp' = 'download'
  ) => {
    setGeneratingId(id);
    try {
      if (type === 'RAB') {
        const rab = rabList.find((r) => r.id === id);
        if (!rab) return;
        const pdf = generateRABPDFBlob(rab);
        if (pdf.url) createdUrlsRef.current.push(pdf.url);
        const title = `RAB ${rab.bulan} ${rab.tahun} (${rab.nomor})`;
        const defaultMessage = buildWhatsAppSummaryMessage('RAB', rab, pdf.filename);

        if (mode === 'download') {
          downloadPDFFile(pdf.url, pdf.filename);
          onNotify(`✅ PDF RAB berhasil dibuat & diunduh (${pdf.filename})`, 'success');
        } else if (mode === 'whatsapp') {
          setWhatsappShare({
            type: 'RAB',
            title,
            blob: pdf.blob,
            url: pdf.url,
            filename: pdf.filename,
            defaultMessage,
          });
        } else {
          openPDFFile(pdf.url);
          onNotify(`✅ Membuka PDF RAB (${pdf.filename})`, 'success');
        }
      } else {
        const lab = computedLabs.find((l) => l.id === id) || labList.find((l) => l.id === id);
        const periodErr = validateLABPeriodForExport(lab);
        if (periodErr || !lab) {
          onNotify(periodErr || 'Silakan pilih periode LAB terlebih dahulu.', 'error');
          return;
        }
        const matchingTrx = transaksiList.filter((t) => t.idLAB === id);
        const computedLab = computeLABRecord(lab, matchingTrx);
        const pdf = generateLABPDFBlob(computedLab, matchingTrx);
        if (pdf.url) createdUrlsRef.current.push(pdf.url);
        const title = `LAB ${lab.bulan} ${lab.tahun} (${lab.nomor})`;
        const defaultMessage = buildWhatsAppSummaryMessage('LAB', computedLab, pdf.filename);

        if (mode === 'download') {
          downloadPDFFile(pdf.url, pdf.filename);
          onNotify(`✅ PDF LAB resmi berhasil dibuat & diunduh (${pdf.filename})`, 'success');
        } else if (mode === 'whatsapp') {
          setWhatsappShare({
            type: 'LAB',
            title,
            blob: pdf.blob,
            url: pdf.url,
            filename: pdf.filename,
            defaultMessage,
          });
        } else {
          openPDFFile(pdf.url);
          onNotify(`✅ Membuka PDF LAB (${pdf.filename})`, 'success');
        }
      }
    } catch (e: any) {
      onNotify('Gagal membuat PDF: ' + (e.message || 'Error'), 'error');
    } finally {
      setGeneratingId(null);
    }
  };

  const handleExportTransaksiExcel = (mode: 'download' | 'whatsapp') => {
    if (filteredTransactions.length === 0) {
      onNotify('Tidak ada data transaksi untuk diekspor ke Excel.', 'error');
      return;
    }

    try {
      const selectedLab =
        filterLabId !== 'all'
          ? computedLabs.find((l) => l.id === filterLabId) ||
            labList.find((l) => l.id === filterLabId) ||
            null
          : null;

      const basePeriod = selectedLab
        ? `${selectedLab.bulan} ${selectedLab.tahun}`
        : 'Semua Periode';
      const filterTags: string[] = [];
      if (filterType === 'masuk') filterTags.push('Uang Masuk');
      if (filterType === 'keluar') filterTags.push('Uang Keluar');
      if (searchQuery.trim()) filterTags.push(`Cari: "${searchQuery.trim()}"`);
      const periodLabel =
        filterTags.length > 0 ? `${basePeriod} (${filterTags.join(', ')})` : basePeriod;

      const isFiltered = Boolean(searchQuery.trim() || filterType !== 'all');
      const excel = generateTransaksiExcelBlob(filteredTransactions, labList, {
        selectedLab,
        periodLabel,
        isFiltered,
        allTransactions: transaksiList,
      });

      if (excel.url) {
        createdUrlsRef.current.push(excel.url);
      }

      if (mode === 'download') {
        downloadExcelFile(excel.url, excel.filename);
        onNotify(`✅ File Excel transaksi berhasil diunduh (${excel.filename})`, 'success');
      } else {
        setWhatsappShare({
          type: 'EXCEL_TRANSAKSI',
          title: `Transaksi Keuangan (${excel.periodLabel})`,
          blob: excel.blob,
          url: excel.url,
          filename: excel.filename,
          mimeType: EXCEL_MIME_TYPE,
          fileFormatLabel: 'File Excel (.xlsx)',
          defaultMessage: buildTransaksiExcelWhatsAppMessage(
            {
              periodLabel: excel.periodLabel,
              rowCount: excel.rowCount,
              totalMasuk: excel.totalMasuk,
              totalKeluar: excel.totalKeluar,
            },
            excel.filename
          ),
        });
      }
    } catch (e: any) {
      onNotify('Gagal membuat file Excel: ' + (e.message || 'Error'), 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* 3-Way Segment Control: Transaksi, LAB, RAB */}
      <div className="flex bg-white p-1 rounded-2xl shadow-xs border border-slate-200 gap-1">
        <button
          type="button"
          onClick={() => setActiveSegment('transaksi')}
          className={`flex-1 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
            activeSegment === 'transaksi'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          💰 Transaksi ({transaksiList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSegment('lab')}
          className={`flex-1 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
            activeSegment === 'lab'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          📅 LAB ({labList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSegment('rab')}
          className={`flex-1 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
            activeSegment === 'rab'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          📝 RAB ({rabList.length})
        </button>
      </div>

      {/* Refresh Button */}
      <button
        type="button"
        onClick={onRefresh}
        disabled={isRefreshing}
        className="w-full py-2 px-3 bg-white hover:bg-slate-50 border border-slate-300 text-emerald-800 font-semibold rounded-xl text-xs sm:text-sm shadow-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-600' : ''}`} />
        <span>{isRefreshing ? 'Memuat data terbaru...' : '🔄 Sinkronkan / Muat Ulang Data'}</span>
      </button>

      {/* SEGMENT 1: RIWAYAT TRANSAKSI KAS */}
      {activeSegment === 'transaksi' && (
        <div className="space-y-3">
          {/* Filter Bar */}
          <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-xs space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari transaksi (keterangan, golongan, atau tanggal)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 bg-slate-50 focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={filterLabId}
                  onChange={(e) => setFilterLabId(e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded-lg text-slate-700 font-medium focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  <option value="all">Semua Bulan LAB</option>
                  {computedLabs.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.bulan} {l.tahun}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value as any)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded-lg text-slate-700 font-medium focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  <option value="all">Semua Tipe (Masuk &amp; Keluar)</option>
                  <option value="masuk">Hanya Uang Masuk (+)</option>
                  <option value="keluar">Hanya Uang Keluar (-)</option>
                </select>
              </div>
            </div>

            {/* Filtered Summary Totals */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center text-[11px] sm:text-xs">
              <div className="p-1.5 bg-emerald-50 rounded-lg border border-emerald-100">
                <span className="text-emerald-800 block text-[10px] font-semibold">Total Masuk</span>
                <strong className="text-emerald-700 block truncate" title={formatRupiah(trxSummary.totalMasuk)}>
                  +{formatRupiah(trxSummary.totalMasuk)}
                </strong>
              </div>
              <div className="p-1.5 bg-rose-50 rounded-lg border border-rose-100">
                <span className="text-rose-800 block text-[10px] font-semibold">Total Keluar</span>
                <strong className="text-rose-700 block truncate" title={formatRupiah(trxSummary.totalKeluar)}>
                  -{formatRupiah(trxSummary.totalKeluar)}
                </strong>
              </div>
              <div className="p-1.5 bg-slate-100 rounded-lg border border-slate-200">
                <span className="text-slate-700 block text-[10px] font-semibold">Selisih Mutasi</span>
                <strong
                  className={`block truncate ${trxSummary.selisih >= 0 ? 'text-slate-900' : 'text-rose-600'}`}
                  title={formatRupiah(trxSummary.selisih)}
                >
                  {formatRupiah(trxSummary.selisih)}
                </strong>
              </div>
            </div>

            {/* Export Excel & WhatsApp Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={filteredTransactions.length === 0}
                onClick={() => handleExportTransaksiExcel('download')}
                className="min-h-[42px] py-2 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 font-semibold rounded-xl text-xs sm:text-sm shadow-2xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Ekspor Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                disabled={filteredTransactions.length === 0}
                onClick={() => handleExportTransaksiExcel('whatsapp')}
                className="min-h-[42px] py-2 px-3 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Kirim Excel ke WhatsApp</span>
              </button>
            </div>
          </div>

          {/* List of Transactions */}
          {filteredTransactions.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl text-center text-slate-400 text-xs sm:text-sm border border-slate-200 shadow-2xs">
              <p className="font-semibold text-slate-600 mb-1">Tidak ada catatan transaksi yang sesuai.</p>
              <p className="text-[11px]">
                {transaksiList.length === 0
                  ? 'Belum ada transaksi. Silakan input transaksi pada tab "Transaksi".'
                  : 'Coba ubah kata kunci pencarian atau reset filter di atas.'}
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              {decoratedTransactions.map(({ trx, mergeInfo }, idx) => {
                const linkedLab = labList.find((l) => l.id === trx.idLAB);
                const isMasuk = Number(trx.masuk) > 0;
                const prevMergeKey = idx > 0 ? decoratedTransactions[idx - 1]?.mergeInfo?.groupKey : null;
                const nextMergeKey =
                  idx < decoratedTransactions.length - 1
                    ? decoratedTransactions[idx + 1]?.mergeInfo?.groupKey
                    : null;
                const isSameGroupAsPrev = Boolean(mergeInfo && prevMergeKey === mergeInfo.groupKey);
                const isSameGroupAsNext = Boolean(mergeInfo && nextMergeKey === mergeInfo.groupKey);

                const dividerClass =
                  idx === 0
                    ? ''
                    : isSameGroupAsPrev
                      ? 'border-t border-dashed border-slate-200/80'
                      : 'border-t border-slate-100';

                const verticalPadClass = mergeInfo
                  ? isSameGroupAsPrev && isSameGroupAsNext
                    ? 'py-2 px-3 sm:px-4'
                    : isSameGroupAsPrev
                      ? 'pt-2 pb-3 sm:pt-2.5 sm:pb-3.5 px-3 sm:px-4'
                      : isSameGroupAsNext
                        ? 'pt-3 pb-2 sm:pt-3.5 sm:pb-2.5 px-3 sm:px-4'
                        : 'p-3 sm:p-4'
                  : 'p-3 sm:p-4';

                return (
                  <div
                    key={trx.id || idx}
                    data-merge-group={mergeInfo ? mergeInfo.groupId : undefined}
                    data-merge-color={mergeInfo ? mergeInfo.color.name : undefined}
                    className={`${dividerClass} ${verticalPadClass} flex items-center justify-between gap-3 text-xs transition-colors ${
                      mergeInfo ? mergeInfo.color.softBgClass : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="min-w-0 flex items-start gap-2.5">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                          isMasuk
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {isMasuk ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 min-w-0">
                          {mergeInfo && (
                            <span
                              className={`w-3 h-3 rounded-full shrink-0 ring-2 ${mergeInfo.color.dotClass} ${mergeInfo.color.ringClass}`}
                              title={`Digabung ke "${mergeInfo.groupLabel}" (Tanda ${mergeInfo.color.name})`}
                              aria-label={`Tanda gabung ${mergeInfo.color.name}: ${mergeInfo.groupLabel}`}
                            />
                          )}
                          <span className="font-semibold text-slate-900 text-xs sm:text-sm truncate">
                            {trx.keterangan || '(Tanpa keterangan)'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500">
                          <span>{formatTanggalIndonesia(trx.tanggal)}</span>
                          {linkedLab && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-emerald-800">
                                {linkedLab.bulan} {linkedLab.tahun}
                              </span>
                            </>
                          )}
                          {trx.tag && trx.tag.trim() && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-teal-700">
                                Golongan: {trx.tag.trim()}
                              </span>
                            </>
                          )}
                          {mergeInfo && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className={`font-semibold ${mergeInfo.color.textClass}`}>
                                Gabung: {mergeInfo.groupLabel}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right tabular-nums">
                        {isMasuk ? (
                          <span className="font-bold text-emerald-600 block text-xs sm:text-sm">
                            +{formatRupiah(trx.masuk)}
                          </span>
                        ) : (
                          <span className="font-bold text-rose-600 block text-xs sm:text-sm">
                            -{formatRupiah(trx.keluar)}
                          </span>
                        )}
                      </div>

                      {onEditTransaksi && (
                        <button
                          type="button"
                          onClick={() => onEditTransaksi(trx)}
                          className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                          title="Edit transaksi"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      )}

                      {onRequestDeleteTransaksi && (
                        <button
                          type="button"
                          onClick={() => onRequestDeleteTransaksi(trx)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          title="Hapus transaksi"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SEGMENT 2: LAB (Laporan Anggaran Bulanan) */}
      {activeSegment === 'lab' && (
        <div id="riwayat-lab-list" className="space-y-3">
          {computedLabs.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl text-center text-slate-400 text-xs sm:text-sm border border-slate-200">
              📭 Belum ada data LAB.
              <br />
              Buat dokumen LAB baru di tab <strong>&quot;Surat&quot;</strong>.
            </div>
          ) : (
            computedLabs.map((l) => {
              const isExpanded = expandedId === l.id;
              const matchingTrx = transaksiList.filter((t) => t.idLAB === l.id);
              const hasMergeGroups = Array.isArray(l.rekapMergeGroups) && l.rekapMergeGroups.length > 0;
              const mergedRowCount = hasMergeGroups
                ? buildMergedRekapRows(matchingTrx, l.rekapMergeGroups, l.saldoAwal).length
                : matchingTrx.length;

              return (
                <div
                  key={l.id}
                  className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                          {l.bulan} {l.tahun}
                        </h3>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          ✅ PDF Siap
                        </span>
                        {hasMergeGroups && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 border border-teal-200">
                            🔗 Rekap Ringkas: {mergedRowCount} baris
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                        <span>{l.nomor} &bull; {matchingTrx.length} transaksi</span>
                        <span className="inline-flex items-center gap-1 font-sans text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                          <Calendar className="w-3 h-3 text-emerald-700" />
                          <span>Tanggal PDF: {formatTanggalIndonesia(l.tanggal) || l.tanggal}</span>
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRequestDeleteLAB(l)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      title="Hapus LAB"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Real-time Stats Grid: Saldo Awal | Masuk | Keluar | Saldo Akhir */}
                  <div className="grid grid-cols-4 gap-1.5 p-3 bg-slate-50 rounded-xl border border-slate-100 text-center text-[10px] sm:text-xs">
                    <div>
                      <div className="flex items-center justify-center gap-1">
                        <span className="text-slate-500">Saldo Awal</span>
                        {onEditSaldoAwalLAB && (
                          <button
                            type="button"
                            onClick={() => onEditSaldoAwalLAB(l)}
                            aria-label={`Ubah Saldo Awal LAB ${l.bulan} ${l.tahun}`}
                            title="Ubah Saldo Awal (termasuk nilai minus)"
                            className="p-0.5 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <strong
                        className={`text-xs sm:text-sm block mt-0.5 truncate tabular-nums ${
                          l.saldoAwal < 0 ? 'text-rose-700' : 'text-slate-800'
                        }`}
                        title={formatRupiah(l.saldoAwal)}
                      >
                        {formatRupiah(l.saldoAwal)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-emerald-800 block font-semibold">Masuk</span>
                      <strong className="text-emerald-700 text-xs sm:text-sm block mt-0.5 truncate tabular-nums" title={formatRupiah(l.totalMasuk)}>
                        +{formatRupiah(l.totalMasuk)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-rose-800 block font-semibold">Keluar</span>
                      <strong className="text-rose-700 text-xs sm:text-sm block mt-0.5 truncate tabular-nums" title={formatRupiah(l.totalKeluar)}>
                        -{formatRupiah(l.totalKeluar)}
                      </strong>
                    </div>
                    <div
                      className={`p-1 rounded-lg border ${
                        l.saldoAkhir < 0
                          ? 'bg-rose-50 border-rose-200'
                          : 'bg-emerald-100/70 border-emerald-200'
                      }`}
                    >
                      <span
                        className={`block font-bold ${
                          l.saldoAkhir < 0 ? 'text-rose-900' : 'text-emerald-900'
                        }`}
                      >
                        Saldo Akhir
                      </span>
                      <strong
                        className={`text-xs sm:text-sm block mt-0.5 truncate tabular-nums ${
                          l.saldoAkhir < 0 ? 'text-rose-700' : 'text-emerald-800'
                        }`}
                        title={formatRupiah(l.saldoAkhir)}
                      >
                        {formatRupiah(l.saldoAkhir)}
                      </strong>
                    </div>
                  </div>

                  {/* Expand Details Trigger */}
                  <button
                    type="button"
                    onClick={() => toggleExpand(l.id)}
                    className="w-full text-xs text-slate-500 hover:text-slate-800 flex items-center justify-center gap-1 py-1 cursor-pointer font-medium"
                  >
                    <span>{isExpanded ? 'Tutup Mutasi Kas' : `Lihat ${matchingTrx.length} Catatan Transaksi`}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {/* Expanded Transactions Table */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 pt-2 space-y-1.5 text-xs">
                      <div className="flex justify-between text-[11px] text-slate-600 bg-slate-100 p-2 rounded-lg font-semibold">
                        <span>Saldo Awal Kas Permulaan:</span>
                        <span className={l.saldoAwal < 0 ? 'text-rose-700' : undefined}>
                          {formatRupiah(l.saldoAwal)}
                        </span>
                      </div>
                      {matchingTrx.length === 0 ? (
                        <p className="text-center text-slate-400 py-3 italic text-[11px]">
                          Belum ada transaksi di bulan LAB ini.
                        </p>
                      ) : (
                        matchingTrx.map((trx, idx) => (
                          <div key={trx.id || idx} className="flex items-center justify-between py-1.5 border-b border-slate-50 gap-2">
                            <div className="min-w-0 pr-1">
                              <span className="font-medium text-slate-800 block truncate">{trx.keterangan}</span>
                              <span className="text-[10px] text-slate-400 block">
                                {formatTanggalIndonesia(trx.tanggal)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="text-right">
                                {trx.masuk > 0 && (
                                  <span className="font-bold text-emerald-600 block">+{formatRupiah(trx.masuk)}</span>
                                )}
                                {trx.keluar > 0 && (
                                  <span className="font-bold text-rose-600 block">-{formatRupiah(trx.keluar)}</span>
                                )}
                              </div>
                              {onEditTransaksi && (
                                <button
                                  type="button"
                                  onClick={() => onEditTransaksi(trx)}
                                  className="p-1 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors cursor-pointer"
                                  title="Edit transaksi"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {onRequestDeleteTransaksi && (
                                <button
                                  type="button"
                                  onClick={() => onRequestDeleteTransaksi(trx)}
                                  className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                                  title="Hapus transaksi"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {onEditTanggalLAB && (
                      <button
                        type="button"
                        onClick={() => onEditTanggalLAB(l)}
                        className="py-2 px-3 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold rounded-xl text-xs sm:text-sm shadow-2xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        title="Ubah Tanggal Surat pada PDF LAB"
                      >
                        <Calendar className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>Ubah Tanggal PDF</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={generatingId === l.id}
                      onClick={() => handleGeneratePDF('LAB', l.id, 'download')}
                      aria-label={`Generate dan unduh PDF LAB ${l.bulan} ${l.tahun}`}
                      className="py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>{generatingId === l.id ? 'Membuat...' : 'Generate & Unduh PDF'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={generatingId === l.id}
                      onClick={() => handleGeneratePDF('LAB', l.id, 'open')}
                      aria-label={`Buka PDF LAB ${l.bulan} ${l.tahun}`}
                      className="py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>Buka PDF</span>
                    </button>
                    <button
                      type="button"
                      disabled={generatingId === l.id}
                      onClick={() => handleGeneratePDF('LAB', l.id, 'whatsapp')}
                      aria-label={`Kirim PDF LAB ${l.bulan} ${l.tahun} ke WhatsApp`}
                      className="py-2 px-3 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Kirim WhatsApp</span>
                    </button>
                    {onUpdateLABRekapMerge && (
                      <button
                        type="button"
                        onClick={() => setMergingLabId(l.id)}
                        aria-label={`Gabung transaksi Rekapitulasi LAB ${l.bulan} ${l.tahun}`}
                        className="col-span-2 py-2 px-3 bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 font-semibold rounded-xl text-xs sm:text-sm shadow-2xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                        <span>
                          {hasMergeGroups
                            ? `Atur Gabung Transaksi Rekap (${mergedRowCount} baris dari ${matchingTrx.length} trx)`
                            : 'Gabung Transaksi Rekapitulasi (Hemat Halaman)'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SEGMENT 3: RAB (Rencana Anggaran Biaya) */}
      {activeSegment === 'rab' && (
        <div id="riwayat-rab-list" className="space-y-3">
          {sortedRabs.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl text-center text-slate-400 text-xs sm:text-sm border border-slate-200">
              📭 Belum ada data RAB.
              <br />
              Buat dokumen RAB baru di tab <strong>&quot;Surat&quot;</strong>.
            </div>
          ) : (
            sortedRabs.map((r) => {
              const isExpanded = expandedId === r.id;
              return (
                <div
                  key={r.id}
                  className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                          {r.bulan} {r.tahun}
                        </h3>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          ✅ PDF Siap
                        </span>
                      </div>
                      <div className="font-mono text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                        <span>{r.nomor} &bull; {r.itemCount} item kebutuhan</span>
                        <span className="inline-flex items-center gap-1 font-sans text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                          <Calendar className="w-3 h-3 text-emerald-700" />
                          <span>Tanggal PDF: {formatTanggalIndonesia(r.tanggal) || r.tanggal}</span>
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRequestDeleteRAB(r)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      title="Hapus RAB"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Summary Box */}
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between text-xs sm:text-sm">
                    <span className="text-slate-600 font-medium">Total Anggaran:</span>
                    <strong className="text-amber-600 text-sm sm:text-base font-extrabold">
                      {formatRupiah(r.total)}
                    </strong>
                  </div>

                  {/* Expand Details Trigger */}
                  <button
                    type="button"
                    onClick={() => toggleExpand(r.id)}
                    className="w-full text-xs text-slate-500 hover:text-slate-800 flex items-center justify-center gap-1 py-1 cursor-pointer font-medium"
                  >
                    <span>{isExpanded ? 'Tutup Rincian' : `Lihat ${r.items ? r.items.length : 0} Rincian Kebutuhan`}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {/* Expanded Items Table */}
                  {isExpanded && r.items && (
                    <div className="border-t border-slate-100 pt-2 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2 pb-1">
                        <span className="text-[11px] font-semibold text-slate-500 uppercase">
                          Daftar Anggaran Rincian:
                        </span>
                        {onEditRAB && (
                          <button
                            type="button"
                            onClick={() => onEditRAB(r)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2 py-0.5 rounded-lg transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Ubah Daftar Anggaran</span>
                          </button>
                        )}
                      </div>
                      {r.items.map((item, idx) => (
                        <div key={item.id || idx} className="flex justify-between py-1 border-b border-slate-50">
                          <span className="text-slate-700">
                            {idx + 1}. {item.rincian}
                          </span>
                          <span className="font-semibold text-slate-900 shrink-0 ml-2">
                            {formatRupiah(item.jumlah)}
                          </span>
                        </div>
                      ))}
                      <div className="text-[11px] text-slate-400 pt-1">
                        Disetujui: {r.ketuaRQ} | Bendahara: {r.bendaharaRQ} | Yayasan: {r.ketuaYayasan}
                      </div>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {onEditTanggalRAB && (
                      <button
                        type="button"
                        onClick={() => onEditTanggalRAB(r)}
                        className="py-2 px-3 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold rounded-xl text-xs sm:text-sm shadow-2xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        title="Ubah Tanggal Surat pada PDF RAB"
                      >
                        <Calendar className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>Ubah Tanggal PDF</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={generatingId === r.id}
                      onClick={() => handleGeneratePDF('RAB', r.id, 'download')}
                      aria-label={`Generate dan unduh PDF RAB ${r.bulan} ${r.tahun}`}
                      className="py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>{generatingId === r.id ? 'Membuat...' : 'Generate & Unduh PDF'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={generatingId === r.id}
                      onClick={() => handleGeneratePDF('RAB', r.id, 'open')}
                      aria-label={`Buka PDF RAB ${r.bulan} ${r.tahun}`}
                      className="py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>Buka PDF</span>
                    </button>
                    <button
                      type="button"
                      disabled={generatingId === r.id}
                      onClick={() => handleGeneratePDF('RAB', r.id, 'whatsapp')}
                      aria-label={`Kirim PDF RAB ${r.bulan} ${r.tahun} ke WhatsApp`}
                      className="py-2 px-3 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Kirim WhatsApp</span>
                    </button>
                    {onEditRAB && (
                      <button
                        type="button"
                        onClick={() => onEditRAB(r)}
                        aria-label={`Ubah daftar anggaran rincian RAB ${r.bulan} ${r.tahun}`}
                        className="col-span-2 py-2 px-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 font-semibold rounded-xl text-xs sm:text-sm shadow-2xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                        <span>Ubah RAB (Daftar Anggaran Rincian)</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Modal Kirim PDF ke WhatsApp */}
      <WhatsAppShareModal
        payload={whatsappShare}
        onClose={() => setWhatsappShare(null)}
        onNotify={onNotify}
      />

      {/* Modal Gabung Transaksi Rekapitulasi LAB */}
      <GabungRekapModal
        isOpen={!!mergingLabId}
        lab={computedLabs.find((l) => l.id === mergingLabId) || null}
        transactions={transaksiList}
        onClose={() => setMergingLabId(null)}
        onSave={async (updatedLab, groups, mergeBukti) => {
          if (onUpdateLABRekapMerge) {
            await onUpdateLABRekapMerge(updatedLab, groups, mergeBukti);
          }
        }}
        onNotify={onNotify}
      />
    </div>
  );
};
