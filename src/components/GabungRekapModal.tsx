import React, { useState, useMemo, useEffect } from 'react';
import { LABRecord, RekapMergeGroup, TransaksiRecord } from '../types';
import { formatRupiah, formatTanggalIndonesia } from '../utils/formatters';
import {
  buildMergedRekapRows,
  suggestDuplicateMergeGroups,
  getTagMergeCandidates,
  suggestTagMergeGroups,
  getAvailableUngroupedTagLabels,
  resolveMergeTagBucket,
  TagMergeCandidate,
  getLabMonthDateOptions,
  buildLabCalendarMonths,
  isDateInLabPeriod,
} from '../utils/rekapMerge';
import {
  X,
  Layers,
  Sparkles,
  Tag,
  RotateCcw,
  Search,
  CheckSquare,
  Square,
  Unlink,
  ListChecks,
  Table,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Calendar,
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
  const [selectedTagFilter, setSelectedTagFilter] = useState<string>('ALL');
  const [showTagCandidates, setShowTagCandidates] = useState<boolean>(true);
  const [activeView, setActiveView] = useState<'select' | 'preview'>('select');
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState<boolean>(false);
  const [calendarMonthIdx, setCalendarMonthIdx] = useState<number>(0);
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
      setSelectedTagFilter('ALL');
      setShowTagCandidates(true);
      setActiveView('select');
      setExpandedGroupId(null);
      setIsDatePickerOpen(false);
      setCalendarMonthIdx(0);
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

  const availableTagFilters = useMemo(() => {
    return getAvailableUngroupedTagLabels(ungroupedTransactions);
  }, [ungroupedTransactions]);

  const filteredUngrouped = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ungroupedTransactions.filter((t) => {
      const tagBucket = resolveMergeTagBucket(t);
      if (selectedTagFilter !== 'ALL') {
        if (!tagBucket || tagBucket.tagKey !== selectedTagFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        (t.keterangan || '').toLowerCase().includes(q) ||
        (t.tanggal || '').includes(q) ||
        (tagBucket?.tagLabel || '').toLowerCase().includes(q)
      );
    });
  }, [ungroupedTransactions, searchQuery, selectedTagFilter]);

  const suggestedDuplicates = useMemo(() => {
    return suggestDuplicateMergeGroups(sortedLabTransactions, groups);
  }, [sortedLabTransactions, groups]);

  const tagMergeCandidates = useMemo(() => {
    return getTagMergeCandidates(sortedLabTransactions, groups);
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

  const labMonthInfo = useMemo(() => {
    if (!lab) {
      return getLabMonthDateOptions('', new Date().getFullYear());
    }
    return getLabMonthDateOptions(lab.bulan, lab.tahun);
  }, [lab]);

  const calendarMonths = useMemo(() => {
    if (!lab) return [];
    return buildLabCalendarMonths(lab.bulan, lab.tahun);
  }, [lab]);

  if (!isOpen || !lab) return null;

  const activeCalendarMonth =
    calendarMonths[Math.min(calendarMonthIdx, Math.max(0, calendarMonths.length - 1))] || null;

  const toggleSelect = (id: string) => {
    const nextIds = selectedIds.includes(id)
      ? selectedIds.filter((item) => item !== id)
      : [...selectedIds, id];
    setSelectedIds(nextIds);

    const nextSet = new Set(nextIds);
    const nextSelected = ungroupedTransactions.filter((t) => nextSet.has(t.id));
    if (nextSelected.length < 2) {
      setCustomKeterangan('');
      setCustomTanggal('');
      setIsDatePickerOpen(false);
      return;
    }

    const firstKet = (nextSelected[0]?.keterangan || '').trim();
    const allSameKet = nextSelected.every(
      (t) => (t.keterangan || '').trim().toLowerCase() === firstKet.toLowerCase()
    );
    const firstTagBucket = resolveMergeTagBucket(nextSelected[0]);
    const allSameTag =
      !!firstTagBucket &&
      nextSelected.every(
        (t) => resolveMergeTagBucket(t)?.tagKey === firstTagBucket.tagKey
      );

    if (allSameKet && firstKet) {
      setCustomKeterangan(`${firstKet} (${nextSelected.length}x)`);
    } else if (allSameTag && firstTagBucket) {
      setCustomKeterangan(`${firstTagBucket.tagLabel} (${nextSelected.length}x)`);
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

  const handleMergeAllByTag = () => {
    const newTagGroups = suggestTagMergeGroups(sortedLabTransactions, groups);
    if (newTagGroups.length === 0) {
      onNotify('Tidak ada lagi tag/golongan dengan minimal 2 transaksi untuk digabungkan.', 'error');
      return;
    }
    setGroups((prev) => [...prev, ...newTagGroups]);
    setSelectedIds([]);
    setSelectedTagFilter('ALL');
    onNotify(
      `🏷️ ${newTagGroups.length} kelompok berdasarkan tag/golongan berhasil digabungkan di pratinjau Rekap!`,
      'success'
    );
  };

  const handleMergeSingleTag = (candidate: TagMergeCandidate) => {
    const newTagGroups = suggestTagMergeGroups(sortedLabTransactions, groups, [
      candidate.bucketKey,
    ]);
    if (newTagGroups.length === 0) return;
    setGroups((prev) => [...prev, ...newTagGroups]);
    const mergedIdSet = new Set(candidate.members.map((m) => m.id));
    setSelectedIds((prev) => prev.filter((id) => !mergedIdSet.has(id)));
    onNotify(
      `✅ ${candidate.members.length} transaksi tag "${candidate.tagLabel}" digabungkan menjadi "${candidate.suggestedKeterangan}"`,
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
    if (!isDateInLabPeriod(customTanggal, lab.bulan, lab.tahun)) {
      onNotify(`Tanggal tampil harus berada pada bulan ${lab.bulan} ${lab.tahun}.`, 'error');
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
    setIsDatePickerOpen(false);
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/65 backdrop-blur-[1px]"
    >
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl h-[92dvh] sm:h-auto sm:max-h-[90vh] flex flex-col overflow-hidden">
        {/* Mobile grab indicator */}
        <div className="sm:hidden pt-2 pb-0.5 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300" aria-hidden="true" />
        </div>

        {/* Compact Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="gabung-rekap-title" className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Gabung Rekap · {lab.bulan} {lab.tahun}
              </h2>
              <p className="text-xs text-slate-500 truncate tabular-nums">
                {sortedLabTransactions.length} trx →{' '}
                <strong className="text-emerald-700">{rekapRows.length} baris</strong> (~{estRekapPages} hal)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal gabung transaksi"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0 -mr-1.5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Sub-tabs */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 bg-slate-50/70 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveView('select')}
              className={`min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeView === 'select'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListChecks className="w-4 h-4 shrink-0" />
              <span>Pilih ({ungroupedTransactions.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('preview')}
              className={`min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeView === 'preview'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table className="w-4 h-4 shrink-0" />
              <span>Hasil ({rekapRows.length})</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3 bg-slate-50/50">
          {activeView === 'select' ? (
            <>
              {/* Concise Tools & Quick Actions (scrolls with content so list gets maximum screen space) */}
              <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2.5">
                <p className="text-xs text-slate-600 leading-snug">
                  Meringkas baris di PDF Rekapitulasi tanpa mengubah transaksi asli maupun saldo.
                </p>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleAutoMergeDuplicates}
                    disabled={suggestedDuplicates.length === 0}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-100 disabled:text-slate-400 text-white text-xs sm:text-sm font-bold rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>
                      Gabung Otomatis
                      {suggestedDuplicates.length > 0 ? ` (${suggestedDuplicates.length})` : ''}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleMergeAllByTag}
                    disabled={tagMergeCandidates.length === 0}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 bg-teal-600 hover:bg-teal-700 disabled:bg-slate-100 disabled:text-slate-400 text-white text-xs sm:text-sm font-bold rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <Tag className="w-4 h-4 shrink-0" />
                    <span>
                      Gabung per Tag
                      {tagMergeCandidates.length > 0 ? ` (${tagMergeCandidates.length})` : ''}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetAll}
                    disabled={groups.length === 0}
                    className="col-span-2 sm:col-span-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 border border-slate-300 text-xs sm:text-sm font-semibold rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>Reset Semua</span>
                  </button>
                </div>

                <label className="flex items-center gap-2.5 pt-1 text-xs text-slate-700 cursor-pointer select-none min-h-[36px]">
                  <input
                    type="checkbox"
                    checked={mergeBukti}
                    onChange={(e) => setMergeBukti(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                  />
                  <span>Ringkas frame lampiran kuitansi PDF</span>
                </label>
              </div>

              {/* Per-Tag / Golongan Quick Merge List */}
              {tagMergeCandidates.length > 0 && (
                <div
                  id="gabung-per-tag-panel"
                  className="bg-white rounded-xl border border-teal-200 overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 bg-teal-50/70 border-b border-teal-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Tag className="w-4 h-4 text-teal-700 shrink-0" />
                      <span className="text-xs font-bold text-teal-950 truncate">
                        Gabung per Tag / Golongan ({tagMergeCandidates.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowTagCandidates((v) => !v)}
                      aria-expanded={showTagCandidates}
                      className="text-xs font-semibold text-teal-800 hover:text-teal-950 inline-flex items-center gap-1 py-1 px-2 rounded-lg hover:bg-teal-100/70 cursor-pointer shrink-0"
                    >
                      <span>{showTagCandidates ? 'Tutup' : 'Pilih Tag'}</span>
                      {showTagCandidates ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {showTagCandidates && (
                    <div className="divide-y divide-slate-100">
                      {tagMergeCandidates.map((cand) => {
                        const isMasuk = cand.totalMasuk > 0 && cand.totalKeluar === 0;
                        return (
                          <div
                            key={cand.bucketKey}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-slate-50/70"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                {cand.tagLabel}
                              </div>
                              <div className="text-[11px] sm:text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 tabular-nums mt-0.5">
                                <span>{cand.members.length} trx</span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`font-semibold ${
                                    isMasuk ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {isMasuk
                                    ? `+${formatRupiah(cand.totalMasuk)}`
                                    : `-${formatRupiah(cand.totalKeluar)}`}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleMergeSingleTag(cand)}
                              aria-label={`Gabung golongan ${cand.tagLabel} (${cand.members.length} transaksi)`}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                            >
                              <Layers className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                              <span>Gabung</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Active Merge Groups */}
              {groups.length > 0 && (
                <div className="bg-white p-3 rounded-xl border border-emerald-200 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-800">
                      Sudah Digabung ({groups.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveView('preview')}
                      className="text-emerald-700 hover:underline font-semibold cursor-pointer py-1"
                    >
                      Lihat Hasil →
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {groups.map((g) => (
                      <div
                        key={g.id}
                        className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-950"
                      >
                        <span className="font-medium truncate max-w-[165px]">{g.keterangan}</span>
                        <span className="text-emerald-700 text-[11px] tabular-nums">
                          ({g.transaksiIds.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUnmergeGroup(g.id)}
                          aria-label={`Pisahkan ${g.keterangan}`}
                          title="Pisahkan kembali"
                          className="w-7 h-7 flex items-center justify-center text-rose-600 hover:text-rose-800 hover:bg-rose-100 rounded-md cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Search & Tag Filter */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari keterangan, tag, atau tanggal..."
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
                {availableTagFilters.length > 0 && (
                  <select
                    id="gabung-tag-filter"
                    aria-label="Filter transaksi berdasarkan tag atau golongan"
                    value={selectedTagFilter}
                    onChange={(e) => setSelectedTagFilter(e.target.value)}
                    className="sm:w-48 min-h-[44px] px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 cursor-pointer"
                  >
                    <option value="ALL">Semua Tag / Golongan</option>
                    {availableTagFilters.map((label) => (
                      <option key={label.toLowerCase()} value={label.toLowerCase()}>
                        {label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Instruction when selecting 0 or 1 */}
              {ungroupedTransactions.length >= 2 && selectedTransactions.length < 2 && (
                <p className="text-xs text-slate-500 px-1">
                  {selectedTransactions.length === 0
                    ? 'Centang minimal 2 transaksi untuk digabungkan manual, atau gunakan Gabung per Tag di atas.'
                    : 'Pilih 1 transaksi lagi untuk mulai menggabungkan.'}
                </p>
              )}

              {filteredUngrouped.length === 0 ? (
                <div className="bg-white p-6 rounded-xl border border-slate-200 text-center text-xs sm:text-sm text-slate-500">
                  {ungroupedTransactions.length === 0
                    ? 'Semua transaksi sudah masuk grup gabungan.'
                    : 'Tidak ada transaksi yang cocok.'}
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                  {filteredUngrouped.map((trx) => {
                    const isChecked = selectedIds.includes(trx.id);
                    const isMasuk = Number(trx.masuk) > 0;
                    const tagBucket = resolveMergeTagBucket(trx);
                    return (
                      <button
                        key={trx.id}
                        type="button"
                        onClick={() => toggleSelect(trx.id)}
                        className={`w-full text-left px-3.5 py-3 min-h-[56px] flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isChecked ? 'bg-emerald-50' : 'hover:bg-slate-50 active:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {isChecked ? (
                            <CheckSquare className="w-5 h-5 text-emerald-600 shrink-0" />
                          ) : (
                            <Square className="w-5 h-5 text-slate-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <span className="text-xs sm:text-sm font-semibold text-slate-900 block truncate">
                              {trx.keterangan}
                            </span>
                            <span className="text-[11px] sm:text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 mt-0.5">
                              <span>{formatTanggalIndonesia(trx.tanggal)}</span>
                              {tagBucket && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-teal-700">
                                    {tagBucket.tagLabel}
                                  </span>
                                </>
                              )}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0 text-xs sm:text-sm font-bold tabular-nums">
                          {isMasuk ? (
                            <span className="text-emerald-700">+{formatRupiah(trx.masuk)}</span>
                          ) : (
                            <span className="text-rose-700">-{formatRupiah(trx.keluar)}</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            /* Tab B: Live Rekapitulasi Preview */
            <div className="space-y-3">
              {/* Totals verification strip at top */}
              <div className="grid grid-cols-3 gap-2 bg-white p-3 rounded-xl border border-slate-200 text-center tabular-nums">
                <div className="min-w-0">
                  <span className="text-slate-500 block text-[11px]">Masuk</span>
                  <strong className="text-emerald-700 text-xs sm:text-sm block truncate">
                    +{formatRupiah(lab.totalMasuk)}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="text-slate-500 block text-[11px]">Keluar</span>
                  <strong className="text-rose-700 text-xs sm:text-sm block truncate">
                    -{formatRupiah(lab.totalKeluar)}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="text-slate-500 block text-[11px]">Saldo Akhir</span>
                  <strong className="text-slate-900 text-xs sm:text-sm block truncate">
                    {formatRupiah(lab.saldoAkhir)}
                  </strong>
                </div>
              </div>

              {rekapRows.length === 0 ? (
                <div className="bg-white p-6 rounded-xl border border-slate-200 text-center text-xs sm:text-sm text-slate-500">
                  Belum ada transaksi pada LAB ini.
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                  {rekapRows.map((row) => {
                    const isExpanded = expandedGroupId === row.id;
                    return (
                      <div key={row.id} className={row.isMerged ? 'bg-emerald-50/40' : ''}>
                        <div className="p-3 sm:px-3.5 flex items-start sm:items-center justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <span className="w-6 h-6 rounded-md bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                              {row.no}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs sm:text-sm font-semibold text-slate-900 leading-snug break-words">
                                {row.keterangan}
                              </div>
                              <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                                <span>{row.tanggalDisplay}</span>
                                <span aria-hidden="true">·</span>
                                <span>Saldo {formatRupiah(row.runningSaldo)}</span>
                                {row.isMerged && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-emerald-700 font-semibold">
                                      {row.sourceTransactions.length} trx
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <div className="text-right text-xs sm:text-sm font-bold tabular-nums">
                              {row.masuk > 0 && (
                                <span className="text-emerald-700 block">+{formatRupiah(row.masuk)}</span>
                              )}
                              {row.keluar > 0 && (
                                <span className="text-rose-700 block">-{formatRupiah(row.keluar)}</span>
                              )}
                            </div>

                            {row.isMerged && row.mergeGroupId && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedGroupId((prev) => (prev === row.id ? null : row.id))
                                  }
                                  aria-label={`Lihat rincian ${row.keterangan}`}
                                  title="Lihat rincian transaksi asli"
                                  className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="w-4 h-4" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUnmergeGroup(row.mergeGroupId!)}
                                  aria-label={`Pisahkan ${row.keterangan}`}
                                  title="Pisahkan kembali"
                                  className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer whitespace-nowrap"
                                >
                                  <Unlink className="w-3.5 h-3.5 shrink-0" />
                                  <span>Pisahkan</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {row.isMerged && isExpanded && (
                          <div className="px-3.5 pb-3 pt-2 space-y-1.5 bg-slate-50 border-t border-slate-100 text-xs">
                            <div className="font-semibold text-slate-500 text-[11px]">
                              Rincian asli ({row.sourceTransactions.length}):
                            </div>
                            {row.sourceTransactions.map((src) => (
                              <div
                                key={src.id}
                                className="flex items-start justify-between gap-2 text-slate-700 py-0.5 tabular-nums"
                              >
                                <span className="min-w-0 break-words">
                                  {formatTanggalIndonesia(src.tanggal)} · {src.keterangan}
                                </span>
                                <span className="font-semibold shrink-0">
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
            </div>
          )}
        </div>

        {/* Docked Merge Builder Panel (cleanly sits above footer without obscuring list) */}
        {activeView === 'select' && selectedTransactions.length >= 2 && (
          <div className="px-4 sm:px-5 py-3 bg-emerald-50 border-t border-emerald-200 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-emerald-900">
                {selectedTransactions.length} dipilih
              </span>
              <div className="flex items-center gap-2 font-bold tabular-nums">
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

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <div className="sm:col-span-3">
                <label
                  htmlFor="gabung-custom-keterangan"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Nama Rekap
                </label>
                <input
                  id="gabung-custom-keterangan"
                  type="text"
                  value={customKeterangan}
                  onChange={(e) => setCustomKeterangan(e.target.value)}
                  placeholder="Contoh: Belanja Dapur (7x)"
                  className="w-full min-h-[42px] px-3 py-1.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="gabung-custom-tanggal"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Tanggal Tampil (Opsional)
                </label>
                {calendarMonths.length > 0 ? (
                  <button
                    id="gabung-custom-tanggal"
                    type="button"
                    onClick={() => {
                      if (customTanggal) {
                        const foundIdx = calendarMonths.findIndex((m) =>
                          m.weeks.some((w) => w.some((c) => c.isoDate === customTanggal))
                        );
                        if (foundIdx >= 0) setCalendarMonthIdx(foundIdx);
                      }
                      setIsDatePickerOpen(true);
                    }}
                    className="w-full min-h-[42px] px-3 py-1.5 text-sm rounded-xl border border-slate-300 bg-white hover:border-emerald-500 focus:outline-none focus:border-emerald-500 flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Calendar className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span
                        className={`truncate ${
                          customTanggal ? 'text-slate-900 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {customTanggal
                          ? formatTanggalIndonesia(customTanggal)
                          : `Otomatis (${lab.bulan} ${lab.tahun})`}
                      </span>
                    </span>
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ) : (
                  <input
                    id="gabung-custom-tanggal"
                    type="date"
                    min={labMonthInfo.minDate}
                    max={labMonthInfo.maxDate}
                    value={customTanggal}
                    onChange={(e) => setCustomTanggal(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 py-1.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-emerald-500"
                  />
                )}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedIds([]);
                  setIsDatePickerOpen(false);
                }}
                className="min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl cursor-pointer whitespace-nowrap"
              >
                Batal Pilih
              </button>
              <button
                type="button"
                onClick={handleMergeSelected}
                className="flex-1 min-h-[44px] py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                Gabungkan ({selectedTransactions.length})
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex items-center gap-2.5 sm:justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveChanges}
            className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {isSaving ? 'Menyimpan...' : 'Simpan Penggabungan'}
          </button>
        </div>
      </div>

      {/* Calendar Date Picker Overlay (locked to LAB month & year) */}
      {isDatePickerOpen && activeCalendarMonth && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pilih Tanggal Tampil ${activeCalendarMonth.label}`}
          onClick={() => setIsDatePickerOpen(false)}
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-xs rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 p-4 space-y-3"
          >
            {/* Mobile grab bar */}
            <div className="sm:hidden flex justify-center -mt-1">
              <div className="w-10 h-1 rounded-full bg-slate-300" aria-hidden="true" />
            </div>

            {/* Calendar Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                {calendarMonths.length > 1 && (
                  <button
                    type="button"
                    disabled={calendarMonthIdx === 0}
                    onClick={() => setCalendarMonthIdx((i) => Math.max(0, i - 1))}
                    aria-label="Bulan sebelumnya"
                    className="w-9 h-9 flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}
                <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate px-1">
                  {activeCalendarMonth.label}
                </h3>
                {calendarMonths.length > 1 && (
                  <button
                    type="button"
                    disabled={calendarMonthIdx >= calendarMonths.length - 1}
                    onClick={() =>
                      setCalendarMonthIdx((i) => Math.min(calendarMonths.length - 1, i + 1))
                    }
                    aria-label="Bulan berikutnya"
                    className="w-9 h-9 flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsDatePickerOpen(false)}
                aria-label="Tutup kalender"
                className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Weekday Names */}
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold">
              <span className="py-1 text-rose-600">Min</span>
              <span className="py-1 text-slate-500">Sen</span>
              <span className="py-1 text-slate-500">Sel</span>
              <span className="py-1 text-slate-500">Rab</span>
              <span className="py-1 text-slate-500">Kam</span>
              <span className="py-1 text-slate-500">Jum</span>
              <span className="py-1 text-slate-500">Sab</span>
            </div>

            {/* Day Grid */}
            <div className="grid grid-cols-7 gap-1 tabular-nums">
              {activeCalendarMonth.weeks.flat().map((cell, idx) => {
                if (!cell.day || !cell.isoDate) {
                  return <div key={`empty-${idx}`} className="h-10" aria-hidden="true" />;
                }
                const isSelected = customTanggal === cell.isoDate;
                return (
                  <button
                    key={cell.isoDate}
                    type="button"
                    aria-label={`${cell.day} ${activeCalendarMonth.label}`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setCustomTanggal(cell.isoDate!);
                      setIsDatePickerOpen(false);
                    }}
                    className={`min-h-[42px] w-full rounded-xl text-sm font-semibold flex items-center justify-center transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-600 text-white shadow-xs font-bold'
                        : 'bg-slate-50 text-slate-800 hover:bg-emerald-50 hover:text-emerald-800 active:bg-emerald-100'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Calendar Footer */}
            <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setCustomTanggal('');
                  setIsDatePickerOpen(false);
                }}
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 cursor-pointer whitespace-nowrap"
              >
                Otomatis (Sesuai Tgl)
              </button>
              <button
                type="button"
                onClick={() => setIsDatePickerOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
