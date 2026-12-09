import React, { useState, useMemo, useRef, useEffect } from 'react';
import { LABRecord, RABRecord, TransaksiRecord } from '../types';
import { formatRupiah, formatTanggalIndonesia } from '../utils/formatters';
import {
  sortRecordsByPeriodDesc,
  getNewestLAB,
  findMatchingRABForPeriod,
  groupTransactionsByTag,
  getEffectiveRekapTagLabel,
} from '../utils/rekapTag';
import {
  Tag,
  ChevronDown,
  ChevronUp,
  Search,
  Edit3,
  PieChart,
  Layers,
  Calendar,
  ArrowDownLeft,
} from 'lucide-react';

interface TabRekapProps {
  labList: LABRecord[];
  rabList: RABRecord[];
  transaksiList: TransaksiRecord[];
  onEditTransaksi: (trx: TransaksiRecord) => void;
}

export const TabRekap: React.FC<TabRekapProps> = ({
  labList,
  rabList,
  transaksiList,
  onEditTransaksi,
}) => {
  const sortedLabs = useMemo(() => sortRecordsByPeriodDesc(labList), [labList]);
  const newestLab = useMemo(() => getNewestLAB(labList), [labList]);
  const hasUserSelectedRef = useRef<boolean>(false);

  const [selectedLabId, setSelectedLabId] = useState<string>(() =>
    newestLab ? newestLab.id : 'all'
  );
  const [typeFilter, setTypeFilter] = useState<'all' | 'keluar' | 'masuk'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (sortedLabs.length === 0) {
      setSelectedLabId('all');
      return;
    }
    const stillExists =
      selectedLabId === 'all' || sortedLabs.some((l) => l.id === selectedLabId);
    if (!hasUserSelectedRef.current || !stillExists) {
      if (newestLab && selectedLabId !== newestLab.id) {
        setSelectedLabId(newestLab.id);
      }
    }
  }, [sortedLabs, newestLab, selectedLabId]);

  const selectedLab = useMemo(
    () =>
      selectedLabId === 'all'
        ? null
        : sortedLabs.find((l) => l.id === selectedLabId) || null,
    [sortedLabs, selectedLabId]
  );

  const matchingRab = useMemo(
    () => findMatchingRABForPeriod(rabList, selectedLab),
    [rabList, selectedLab]
  );

  const periodTransactions = useMemo(() => {
    const base =
      selectedLabId === 'all'
        ? transaksiList
        : transaksiList.filter((t) => t.idLAB === selectedLabId);

    if (!searchQuery.trim()) return base;
    const q = searchQuery.toLowerCase().trim();
    return base.filter((t) => {
      const effectiveTag = getEffectiveRekapTagLabel(t).toLowerCase();
      const ketMatch = (t.keterangan || '').toLowerCase().includes(q);
      return effectiveTag.includes(q) || ketMatch;
    });
  }, [transaksiList, selectedLabId, searchQuery]);

  const rekapResult = useMemo(
    () =>
      groupTransactionsByTag(periodTransactions, {
        rabForComparison: matchingRab,
        typeFilter,
      }),
    [periodTransactions, matchingRab, typeFilter]
  );

  const toggleGroup = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-4">
      {/* Header & Filter Controls */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <PieChart className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Rekapitulasi per Tag / Golongan
              </h2>
              <p className="text-[11px] text-slate-500">
                Pengelompokan &amp; total nominal internal (tidak tercetak pada surat PDF).
              </p>
            </div>
          </div>
        </div>

        {/* Period & Search */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label
              htmlFor="rekap-period-select"
              className="text-[11px] font-bold text-slate-600 flex items-center gap-1"
            >
              <Calendar className="w-3.5 h-3.5 text-emerald-600" />
              <span>Bulan LAB</span>
            </label>
            <select
              id="rekap-period-select"
              value={selectedLabId}
              onChange={(e) => {
                hasUserSelectedRef.current = true;
                setSelectedLabId(e.target.value);
              }}
              className="w-full px-3 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 cursor-pointer"
            >
              {sortedLabs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.bulan} {l.tahun} ({l.nomor})
                </option>
              ))}
              <option value="all">Semua Bulan LAB</option>
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="rekap-search"
              className="text-[11px] font-bold text-slate-600 flex items-center gap-1"
            >
              <Search className="w-3.5 h-3.5 text-slate-500" />
              <span>Cari Golongan / Transaksi</span>
            </label>
            <input
              id="rekap-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Contoh: Dapur, Listrik..."
              className="w-full px-3 py-2.5 text-xs sm:text-sm text-slate-800 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        {/* Type Filter Segmented Control */}
        <div
          role="group"
          aria-label="Filter Jenis Arus Kas Rekap"
          className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl"
        >
          <button
            type="button"
            onClick={() => setTypeFilter('all')}
            className={`min-h-[38px] py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              typeFilter === 'all'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Semua
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('keluar')}
            className={`min-h-[38px] py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              typeFilter === 'keluar'
                ? 'bg-rose-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-rose-700'
            }`}
          >
            Kas Keluar
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('masuk')}
            className={`min-h-[38px] py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              typeFilter === 'masuk'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-emerald-700'
            }`}
          >
            Kas Masuk
          </button>
        </div>

        {/* Totals Strip */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center text-[11px] sm:text-xs">
          <div className="p-2 bg-rose-50 rounded-xl border border-rose-100">
            <span className="text-rose-800 block text-[10px] font-semibold">Total Keluar</span>
            <strong
              className="text-rose-700 block truncate tabular-nums"
              title={formatRupiah(rekapResult.grandTotalKeluar)}
            >
              -{formatRupiah(rekapResult.grandTotalKeluar)}
            </strong>
          </div>
          <div className="p-2 bg-emerald-50 rounded-xl border border-emerald-100">
            <span className="text-emerald-800 block text-[10px] font-semibold">Total Masuk</span>
            <strong
              className="text-emerald-700 block truncate tabular-nums"
              title={formatRupiah(rekapResult.grandTotalMasuk)}
            >
              +{formatRupiah(rekapResult.grandTotalMasuk)}
            </strong>
          </div>
          <div className="p-2 bg-slate-100 rounded-xl border border-slate-200">
            <span className="text-slate-700 block text-[10px] font-semibold">Kelompok</span>
            <strong className="text-slate-900 block truncate tabular-nums">
              {rekapResult.groups.length} Grup &bull; {rekapResult.totalTransactions} Trx
            </strong>
          </div>
        </div>
      </div>

      {/* Grouped Tag Cards */}
      {rekapResult.groups.length === 0 ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-1.5">
          <p className="text-sm font-bold text-slate-700">
            Belum ada transaksi untuk direkap pada periode ini.
          </p>
          <p className="text-xs text-slate-500">
            Catat transaksi dengan memilih Tag / Golongan pada menu &quot;Transaksi&quot; atau ubah filter bulan LAB di atas.
          </p>
        </div>
      ) : (
        <div id="rekap-tag-groups" className="space-y-2.5">
          {rekapResult.groups.map((group) => {
            const isExpanded = Boolean(expandedKeys[group.tagKey]);
            const hasBudget =
              group.rabAnggaran !== null && group.rabAnggaran > 0 && group.totalKeluar > 0;
            const budgetPct = hasBudget
              ? Math.round((group.totalKeluar / group.rabAnggaran!) * 100)
              : 0;
            const isOverBudget = hasBudget && group.totalKeluar > group.rabAnggaran!;

            return (
              <div
                key={group.tagKey}
                data-rekap-tag={group.tagLabel}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleGroup(group.tagKey)}
                  aria-expanded={isExpanded}
                  className="w-full text-left p-3.5 sm:p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex items-start gap-2.5 flex-1">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        group.isAutoIncome
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                          : group.isUntagged
                          ? 'bg-slate-100 text-slate-500'
                          : 'bg-teal-50 text-teal-700 border border-teal-200/70'
                      }`}
                    >
                      {group.isAutoIncome ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : group.isUntagged ? (
                        <Layers className="w-4 h-4" />
                      ) : (
                        <Tag className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`font-bold text-sm sm:text-base truncate ${
                            group.isAutoIncome
                              ? 'text-emerald-900'
                              : group.isUntagged
                              ? 'text-slate-600'
                              : 'text-slate-900'
                          }`}
                        >
                          {group.tagLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{group.count} transaksi</span>
                        {group.isAutoIncome && (
                          <>
                            <span aria-hidden="true">&middot;</span>
                            <span className="text-emerald-700 font-medium">
                              Otomatis Uang Masuk
                            </span>
                          </>
                        )}
                        {hasBudget && (
                          <>
                            <span aria-hidden="true">&middot;</span>
                            <span
                              className={`font-medium tabular-nums ${
                                isOverBudget ? 'text-rose-600' : 'text-slate-600'
                              }`}
                            >
                              Anggaran RAB: {formatRupiah(group.rabAnggaran)} ({budgetPct}%)
                            </span>
                          </>
                        )}
                      </div>
                      {hasBudget && (
                        <div className="w-full max-w-xs h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              isOverBudget ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(4, budgetPct))}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right tabular-nums">
                      {typeFilter !== 'masuk' && group.totalKeluar > 0 && (
                        <span className="font-extrabold text-rose-700 text-sm sm:text-base block">
                          -{formatRupiah(group.totalKeluar)}
                        </span>
                      )}
                      {typeFilter !== 'keluar' && group.totalMasuk > 0 && (
                        <span className="font-extrabold text-emerald-700 text-sm sm:text-base block">
                          +{formatRupiah(group.totalMasuk)}
                        </span>
                      )}
                      {group.totalKeluar === 0 && group.totalMasuk === 0 && (
                        <span className="font-bold text-slate-500 text-sm block">Rp 0</span>
                      )}
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/50 divide-y divide-slate-100">
                    {group.transactions.map((trx) => {
                      const isMasuk = Number(trx.masuk) > 0;
                      const linkedLab =
                        selectedLabId === 'all'
                          ? sortedLabs.find((l) => l.id === trx.idLAB)
                          : null;
                      return (
                        <div
                          key={trx.id}
                          className="px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-semibold text-slate-800 truncate">
                              {trx.keterangan || '(Tanpa keterangan)'}
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5">
                              <span>{formatTanggalIndonesia(trx.tanggal)}</span>
                              {linkedLab && (
                                <>
                                  <span aria-hidden="true">&middot;</span>
                                  <span className="text-emerald-800 font-medium">
                                    {linkedLab.bulan} {linkedLab.tahun}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-bold tabular-nums ${
                                isMasuk ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {isMasuk
                                ? `+${formatRupiah(trx.masuk)}`
                                : `-${formatRupiah(trx.keluar)}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => onEditTransaksi(trx)}
                              className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                              title="Ubah transaksi atau golongan"
                              aria-label={`Ubah transaksi ${trx.keterangan}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
