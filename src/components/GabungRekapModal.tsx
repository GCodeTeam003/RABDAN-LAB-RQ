import React, { useState, useMemo, useEffect } from 'react';
import { LABRecord, RekapMergeGroup, TransaksiRecord } from '../types';
import { formatRupiah, formatTanggalIndonesia } from '../utils/formatters';
import {
  buildMergedRekapRows,
  suggestDuplicateMergeGroups,
} from '../utils/rekapMerge';
import {
  X,
  Layers,
  Sparkles,
  RotateCcw,
  Search,
  CheckSquare,
  Square,
  Unlink,
  ListChecks,
  Table,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface GabungRekapModalProps {
  isOpen: boolean;
  lab: LABRecord | null;
  transactions: TransaksiRecord[];
  onClose: () => void;
  onSave: (
    updatedLab: LABRecord,
    groups: RekapMergeGroup[],
    mergeBuktiTransaksi: boolean
  ) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const GabungRekapModal: React.FC<GabungRekapModalProps> = ({
  isOpen,
  lab,
  transactions,
  onClose,
  onSave,
  onNotify,
}) => {
  const [groups, setGroups] = useState<RekapMergeGroup[]>([]);
  const [mergeBukti, setMergeBukti] = useState<boolean>(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customKeterangan, setCustomKeterangan] = useState<string>('');
  const [customTanggal, setCustomTanggal] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeView, setActiveView] = useState<'select' | 'preview'>('select');
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const sortedLabTransactions = useMemo(() => {
    if (!lab) return [];
    return [...(transactions || [])]
      .filter((t) => t.idLAB === lab.id)
      .sort((a, b) => (a.tanggal || '').localeCompare(b.tanggal || ''));
  }, [lab, transactions]);

  const labId = lab?.id ?? null;

  useEffect(() => {
    if (isOpen && lab) {
      setGroups(Array.isArray(lab.rekapMergeGroups) ? lab.rekapMergeGroups : []);
      setMergeBukti(lab.mergeBuktiTransaksi !== false);
      setSelectedIds([]);
      setCustomKeterangan('');
      setCustomTanggal('');
      setSearchQuery('');
      setActiveView('select');
      setExpandedGroupId(null);
    }
    // Initialize only when modal opens or targets a different LAB ID;
    // ignore background polling/Firestore updates of the same LAB object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, labId]);

  const groupedIdSet = useMemo(() => {
    const set = new Set<string>();
    groups.forEach((g) => {
      (g.transaksiIds || []).forEach((id) => set.add(id));
    });
    return set;
  }, [groups]);

  const ungroupedTransactions = useMemo(() => {
    return sortedLabTransactions.filter((t) => !groupedIdSet.has(t.id));
  }, [sortedLabTransactions, groupedIdSet]);

  const filteredUngrouped = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ungroupedTransactions;
    return ungroupedTransactions.filter(
      (t) =>
        (t.keterangan || '').toLowerCase().includes(q) ||
        (t.tanggal || '').includes(q)
    );
  }, [ungroupedTransactions, searchQuery]);

  const suggestedDuplicates = useMemo(() => {
    return suggestDuplicateMergeGroups(sortedLabTransactions, groups);
  }, [sortedLabTransactions, groups]);

  const rekapRows = useMemo(() => {
    if (!lab) return [];
    return buildMergedRekapRows(sortedLabTransactions, groups, lab.saldoAwal);
  }, [lab, sortedLabTransactions, groups]);

  const selectedTransactions = useMemo(() => {
    const selectedSet = new Set(selectedIds);
    return ungroupedTransactions.filter((t) => selectedSet.has(t.id));
  }, [ungroupedTransactions, selectedIds]);

  const selectionSummary = useMemo(() => {
    const totalMasuk = selectedTransactions.reduce((s, t) => s + (Number(t.masuk) || 0), 0);
    const totalKeluar = selectedTransactions.reduce((s, t) => s + (Number(t.keluar) || 0), 0);
    return { totalMasuk, totalKeluar };
  }, [selectedTransactions]);

  if (!isOpen || !lab) return null;

  const toggleSelect = (id: string) => {
    const nextIds = selectedIds.includes(id)
      ? selectedIds.filter((item) => item !== id)
      : [...selectedIds, id];
    setSelectedIds(nextIds);

    const nextSet = new Set(nextIds);
    const nextSelected = ungroupedTransactions.filter((t) => nextSet.has(t.id));
    if (nextSelected.length < 2) {
      setCustomKeterangan('');
      return;
    }

    const firstKet = (nextSelected[0]?.keterangan || '').trim();
    const allSame = nextSelected.every(
      (t) => (t.keterangan || '').trim().toLowerCase() === firstKet.toLowerCase()
    );
    if (allSame && firstKet) {
      setCustomKeterangan(`${firstKet} (${nextSelected.length}x)`);
    } else {
      const uniqueNames = [
        ...new Set(nextSelected.map((t) => (t.keterangan || '').trim()).filter(Boolean)),
      ];
      const joined = uniqueNames.slice(0, 2).join(' + ');
      setCustomKeterangan(
        uniqueNames.length > 2 ? `${joined} (+${uniqueNames.length - 2} lainnya)` : joined
      );
    }
  };

  const handleAutoMergeDuplicates = () => {
    if (suggestedDuplicates.length === 0) {
      onNotify('Tidak ada lagi transaksi dengan keterangan sama untuk digabung otomatis.', 'error');
      return;
    }
    setGroups((prev) => [...prev, ...suggestedDuplicates]);
    setSelectedIds([]);
    onNotify(
      `✨ ${suggestedDuplicates.length} kelompok transaksi dengan keterangan sama berhasil digabungkan di pratinjau Rekap!`,
      'success'
    );
  };

  const handleMergeSelected = () => {
    if (selectedTransactions.length < 2) {
      onNotify('Pilih minimal 2 transaksi untuk digabungkan.', 'error');
      return;
    }
    const label = customKeterangan.trim();
    if (!label) {
      onNotify('Keterangan gabungan tidak boleh kosong.', 'error');
      return;
    }

    const newGroup: RekapMergeGroup = {
      id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      keterangan: label,
      ...(customTanggal.trim() ? { tanggal: customTanggal.trim() } : {}),
      transaksiIds: selectedTransactions.map((t) => t.id),
    };

    setGroups((prev) => [...prev, newGroup]);
    setSelectedIds([]);
    setCustomKeterangan('');
    setCustomTanggal('');
    onNotify(`✅ ${selectedTransactions.length} transaksi digabungkan menjadi "${label}"`, 'success');
  };

  const handleUnmergeGroup = (groupId: string) => {
    setGroups((prev) => prev.filter((g) => g.id !== groupId));
    if (expandedGroupId === groupId) setExpandedGroupId(null);
  };

  const handleResetAll = () => {
    setGroups([]);
    setSelectedIds([]);
    setExpandedGroupId(null);
  };

  const handleSaveChanges = async () => {
    setIsSaving(true);
    try {
      const updatedLab: LABRecord = {
        ...lab,
        rekapMergeGroups: groups,
        mergeBuktiTransaksi: mergeBukti,
      };
      await onSave(updatedLab, groups, mergeBukti);
      onClose();
    } catch (err: any) {
      onNotify('Gagal menyimpan pengaturan penggabungan: ' + (err.message || 'Error'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const estRekapPages = Math.max(1, Math.ceil((rekapRows.length + 1) / 34));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gabung-rekap-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/65"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 id="gabung-rekap-title" className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  Gabung Transaksi Rekapitulasi
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-600 truncate">
                  LAB {lab.bulan} {lab.tahun} &bull; {sortedLabTransactions.length} transaksi asli &rarr;{' '}
                  <strong className="text-emerald-700">{rekapRows.length} baris rekap</strong> (~{estRekapPages} hal. tabel)
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal gabung transaksi"
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Notice + Quick Actions */}
        <div className="px-4 sm:px-5 py-3 bg-emerald-50/70 border-b border-emerald-100 space-y-2.5">
          <p className="text-[11px] sm:text-xs text-emerald-900 leading-relaxed">
            <strong>Transaksi asli tetap utuh &amp; terperinci.</strong> Penggabungan ini hanya meringkas baris pada
            halaman <strong>REKAPITULASI KEUANGAN</strong> di PDF LAB agar lebih hemat halaman tanpa mengubah nominal saldo.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAutoMergeDuplicates}
              disabled={suggestedDuplicates.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Gabung Otomatis Keterangan Sama
                {suggestedDuplicates.length > 0 ? ` (${suggestedDuplicates.length} grup)` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={handleResetAll}
              disabled={groups.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 border border-slate-300 text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset ke Terperinci</span>
            </button>
          </div>

          <label className="flex items-start gap-2 text-[11px] sm:text-xs text-slate-700 cursor-pointer select-none pt-0.5">
            <input
              type="checkbox"
              checked={mergeBukti}
              onChange={(e) => setMergeBukti(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
            />
            <span>
              Sesuaikan frame <strong>Lampiran Bukti Transaksi</strong> dengan baris gabungan Rekapitulasi (agar jumlah halaman kuitansi juga lebih ringkas)
            </span>
          </label>
        </div>

        {/* Sub-tabs inside modal */}
        <div className="px-4 sm:px-5 pt-2.5 pb-2 border-b border-slate-200 bg-white flex gap-1.5">
          <button
            type="button"
            onClick={() => setActiveView('select')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeView === 'select'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Pilih &amp; Gabungkan ({ungroupedTransactions.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('preview')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeView === 'preview'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table className="w-3.5 h-3.5" />
            <span>Hasil Rekapitulasi ({rekapRows.length} baris)</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/50">
          {activeView === 'select' ? (
            <>
              {/* Active Merge Groups Summary Chips */}
              {groups.length > 0 && (
                <div className="bg-white p-3 rounded-xl border border-emerald-200 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-emerald-900">
                      Grup Gabungan Aktif ({groups.length} grup)
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveView('preview')}
                      className="text-emerald-700 hover:underline font-semibold cursor-pointer"
                    >
                      Lihat Tabel Rekap &rarr;
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {groups.map((g) => (
                      <div
                        key={g.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-900"
                      >
                        <span className="font-semibold truncate max-w-[180px]">{g.keterangan}</span>
                        <span className="text-emerald-700">({g.transaksiIds.length})</span>
                        <button
                          type="button"
                          onClick={() => handleUnmergeGroup(g.id)}
                          aria-label={`Pisahkan ${g.keterangan}`}
                          title="Pisahkan kembali"
                          className="text-rose-600 hover:text-rose-800 cursor-pointer ml-0.5"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Search ungrouped */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari transaksi belum digabung..."
                  className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              {filteredUngrouped.length === 0 ? (
                <div className="bg-white p-6 rounded-xl border border-slate-200 text-center text-xs text-slate-500">
                  {ungroupedTransactions.length === 0
                    ? 'Semua transaksi pada LAB ini sudah masuk dalam grup penggabungan.'
                    : 'Tidak ada transaksi yang cocok dengan pencarian.'}
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                  {filteredUngrouped.map((trx) => {
                    const isChecked = selectedIds.includes(trx.id);
                    const isMasuk = Number(trx.masuk) > 0;
                    return (
                      <button
                        key={trx.id}
                        type="button"
                        onClick={() => toggleSelect(trx.id)}
                        className={`w-full text-left p-3 flex items-center justify-between gap-2.5 text-xs transition-colors cursor-pointer ${
                          isChecked ? 'bg-emerald-50/90' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900 block truncate">
                              {trx.keterangan}
                            </span>
                            <span className="text-[11px] text-slate-500 block">
                              {formatTanggalIndonesia(trx.tanggal)}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-bold">
                          {isMasuk ? (
                            <span className="text-emerald-600">+{formatRupiah(trx.masuk)}</span>
                          ) : (
                            <span className="text-rose-600">-{formatRupiah(trx.keluar)}</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Manual Merge Builder Panel when >= 2 selected */}
              {selectedTransactions.length >= 2 && (
                <div className="sticky bottom-0 bg-white p-3.5 rounded-xl border-2 border-emerald-500 shadow-lg space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-emerald-800">
                      Dipilih {selectedTransactions.length} transaksi
                    </span>
                    <div className="flex items-center gap-2 font-semibold">
                      {selectionSummary.totalMasuk > 0 && (
                        <span className="text-emerald-700">
                          +{formatRupiah(selectionSummary.totalMasuk)}
                        </span>
                      )}
                      {selectionSummary.totalKeluar > 0 && (
                        <span className="text-rose-700">
                          -{formatRupiah(selectionSummary.totalKeluar)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        Nama Keterangan di Rekapitulasi
                      </label>
                      <input
                        type="text"
                        value={customKeterangan}
                        onChange={(e) => setCustomKeterangan(e.target.value)}
                        placeholder="Contoh: Belanja Dapur (7x)"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        Tanggal Tampil (Opsional)
                      </label>
                      <input
                        type="date"
                        value={customTanggal}
                        onChange={(e) => setCustomTanggal(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      Batal Pilih
                    </button>
                    <button
                      type="button"
                      onClick={handleMergeSelected}
                      className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
                    >
                      🔗 Gabungkan {selectedTransactions.length} Transaksi Pilihan
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Tab B: Live Rekapitulasi Preview */
            <div className="space-y-2.5">
              {rekapRows.length === 0 ? (
                <div className="bg-white p-6 rounded-xl border border-slate-200 text-center text-xs text-slate-500">
                  Belum ada transaksi pada LAB ini.
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                  {rekapRows.map((row) => {
                    const isExpanded = expandedGroupId === row.id;
                    return (
                      <div key={row.id} className={row.isMerged ? 'bg-emerald-50/40' : ''}>
                        <div className="p-3 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="w-6 h-6 rounded-md bg-slate-100 text-slate-700 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                              {row.no}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-slate-900">{row.keterangan}</span>
                                {row.isMerged && (
                                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                                    Gabungan {row.sourceTransactions.length} trx
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                                <span>{row.tanggalDisplay}</span>
                                <span>&bull;</span>
                                <span>Saldo: {formatRupiah(row.runningSaldo)}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <div className="text-right font-bold">
                              {row.masuk > 0 && (
                                <span className="text-emerald-600 block">+{formatRupiah(row.masuk)}</span>
                              )}
                              {row.keluar > 0 && (
                                <span className="text-rose-600 block">-{formatRupiah(row.keluar)}</span>
                              )}
                            </div>

                            {row.isMerged && row.mergeGroupId && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedGroupId((prev) => (prev === row.id ? null : row.id))
                                  }
                                  aria-label={`Lihat rincian ${row.keterangan}`}
                                  title="Lihat rincian transaksi asli"
                                  className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUnmergeGroup(row.mergeGroupId!)}
                                  aria-label={`Pisahkan ${row.keterangan}`}
                                  title="Pisahkan kembali"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
                                >
                                  <Unlink className="w-3 h-3" />
                                  <span>Pisahkan</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {row.isMerged && isExpanded && (
                          <div className="px-4 pb-3 pt-1 space-y-1 bg-slate-50 border-t border-slate-100 text-[11px]">
                            <div className="font-semibold text-slate-500">
                              Rincian transaksi asli (tetap tersimpan terperinci):
                            </div>
                            {row.sourceTransactions.map((src) => (
                              <div key={src.id} className="flex justify-between text-slate-700 py-0.5">
                                <span>
                                  {formatTanggalIndonesia(src.tanggal)} &bull; {src.keterangan}
                                </span>
                                <span className="font-semibold">
                                  {src.masuk > 0
                                    ? `+${formatRupiah(src.masuk)}`
                                    : `-${formatRupiah(src.keluar)}`}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Totals verification footer */}
              <div className="grid grid-cols-3 gap-2 bg-white p-3 rounded-xl border border-slate-200 text-center text-xs">
                <div>
                  <span className="text-slate-500 block text-[10px]">Total Masuk</span>
                  <strong className="text-emerald-700">+{formatRupiah(lab.totalMasuk)}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Total Keluar</span>
                  <strong className="text-rose-700">-{formatRupiah(lab.totalKeluar)}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Saldo Akhir</span>
                  <strong className="text-slate-900">{formatRupiah(lab.saldoAkhir)}</strong>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveChanges}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isSaving ? 'Menyimpan...' : '💾 Simpan Penggabungan Rekap'}
          </button>
        </div>
      </div>
    </div>
  );
};
