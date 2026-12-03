import React, { useState, useEffect } from 'react';
import { RABItem, RABRecord } from '../types';
import {
  BULAN_NAMES,
  calculateRABTotal,
  computeUpdatedRABRecord,
  formatRupiah,
  validateRABItems,
} from '../utils/formatters';
import {
  X,
  Check,
  Edit3,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronUp,
  FileText,
} from 'lucide-react';

interface EditRABModalProps {
  isOpen: boolean;
  onClose: () => void;
  rab: RABRecord | null;
  onSave: (updatedRab: RABRecord) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const EditRABModal: React.FC<EditRABModalProps> = ({
  isOpen,
  onClose,
  rab,
  onSave,
  onNotify,
}) => {
  const [items, setItems] = useState<RABItem[]>([]);
  const [nomor, setNomor] = useState<string>('');
  const [bulan, setBulan] = useState<string>('November');
  const [tahun, setTahun] = useState<number>(new Date().getFullYear());
  const [kota, setKota] = useState<string>('Kibang Budi Jaya');
  const [ketuaRQ, setKetuaRQ] = useState<string>('AL MUTAQIN');
  const [bendaharaRQ, setBendaharaRQ] = useState<string>('HAMIDAH FAUZIYAH');
  const [ketuaYayasan, setKetuaYayasan] = useState<string>('SURYADI');
  const [showMeta, setShowMeta] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Sync only on modal open or target RAB change so background syncs never wipe edits
  useEffect(() => {
    if (isOpen && rab) {
      const clonedItems =
        Array.isArray(rab.items) && rab.items.length > 0
          ? rab.items.map((it, idx) => ({
              id: it.id || `rab-item-${idx + 1}`,
              rincian: it.rincian || '',
              jumlah: Number(it.jumlah) || 0,
            }))
          : [{ id: `rab-item-${Date.now()}`, rincian: '', jumlah: 0 }];
      setItems(clonedItems);
      setNomor(rab.nomor || '');
      setBulan(rab.bulan || 'November');
      setTahun(Number(rab.tahun) || new Date().getFullYear());
      setKota(rab.kota || 'Kibang Budi Jaya');
      setKetuaRQ(rab.ketuaRQ || 'AL MUTAQIN');
      setBendaharaRQ(rab.bendaharaRQ || 'HAMIDAH FAUZIYAH');
      setKetuaYayasan(rab.ketuaYayasan || 'SURYADI');
      setShowMeta(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, rab?.id]);

  if (!isOpen || !rab) return null;

  const newTotal = calculateRABTotal(items);
  const oldTotal = Number(rab.total) || 0;
  const delta = newTotal - oldTotal;

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      { id: `rab-item-${Date.now()}-${prev.length + 1}`, rincian: '', jumlah: 0 },
    ]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) {
      onNotify('Minimal harus ada 1 item pada Daftar Anggaran Rincian.', 'error');
      return;
    }
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMoveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleChangeRincian = (index: number, value: string) => {
    setItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], rincian: value };
      return next;
    });
  };

  const handleChangeJumlah = (index: number, value: string) => {
    const parsed = Math.max(0, Number(value) || 0);
    setItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], jumlah: parsed };
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomor.trim()) {
      onNotify('Nomor surat RAB tidak boleh kosong.', 'error');
      return;
    }

    const validation = validateRABItems(items);
    if (!validation.ok) {
      onNotify(validation.error, 'error');
      return;
    }

    setIsSaving(true);
    try {
      const updatedRab = computeUpdatedRABRecord(rab, validation.cleanItems, {
        nomor: nomor.trim(),
        bulan,
        tahun: Number(tahun) || rab.tahun,
        kota: kota.trim() || 'Kibang Budi Jaya',
        ketuaRQ: ketuaRQ.trim() || 'AL MUTAQIN',
        bendaharaRQ: bendaharaRQ.trim() || 'HAMIDAH FAUZIYAH',
        ketuaYayasan: ketuaYayasan.trim() || 'SURYADI',
      });

      await onSave(updatedRab);
      onClose();
    } catch (err: any) {
      onNotify('Gagal menyimpan perubahan RAB: ' + (err?.message || 'Error'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-rab-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
    >
      <div className="bg-white rounded-2xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Edit3 className="w-4 h-4 text-amber-700" />
            </div>
            <div className="min-w-0">
              <h3 id="edit-rab-modal-title" className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Ubah Daftar Anggaran Rincian RAB
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {rab.bulan} {rab.tahun} &bull; {rab.nomor}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal ubah RAB"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="mt-3 flex flex-col min-h-0 flex-1">
          <div className="overflow-y-auto pr-1 space-y-3.5 flex-1">
            {/* Daftar Anggaran Rincian */}
            <div className="bg-slate-50 p-3 sm:p-3.5 rounded-xl border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Daftar Anggaran Rincian ({items.length} item)</span>
                </span>
                <span className="text-[11px] text-slate-500">
                  Urutan sesuai lampiran PDF
                </span>
              </div>

              <div className="space-y-2">
                {items.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                        Item #{idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveItem(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Pindahkan item ${idx + 1} ke atas`}
                          title="Naikkan urutan"
                          className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveItem(idx, 1)}
                          disabled={idx === items.length - 1}
                          aria-label={`Pindahkan item ${idx + 1} ke bawah`}
                          title="Turunkan urutan"
                          className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          disabled={items.length <= 1}
                          aria-label={`Hapus item ${idx + 1}`}
                          title={items.length <= 1 ? 'Minimal 1 item' : 'Hapus item'}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <div className="sm:col-span-7">
                        <input
                          type="text"
                          aria-label={`Rincian kebutuhan item ${idx + 1}`}
                          value={item.rincian}
                          onChange={(e) => handleChangeRincian(idx, e.target.value)}
                          placeholder="Rincian kebutuhan..."
                          required
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                        />
                      </div>
                      <div className="sm:col-span-5 relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
                          Rp
                        </span>
                        <input
                          type="number"
                          aria-label={`Jumlah anggaran item ${idx + 1}`}
                          value={item.jumlah || ''}
                          onChange={(e) => handleChangeJumlah(idx, e.target.value)}
                          placeholder="0"
                          min="1"
                          required
                          className="w-full pl-8 pr-2.5 py-2 text-xs sm:text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 text-right font-mono"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleAddItem}
                className="w-full py-2 px-3 border-2 border-dashed border-emerald-400 hover:bg-emerald-50 text-emerald-700 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Item Kebutuhan</span>
              </button>
            </div>

            {/* Summary Total Box */}
            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Total Sebelumnya:</span>
                <span className="font-semibold">{formatRupiah(oldTotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs sm:text-sm font-bold text-slate-800">Total Anggaran Baru:</span>
                <strong className="text-base sm:text-lg font-black text-amber-800">
                  {formatRupiah(newTotal)}
                </strong>
              </div>
              {delta !== 0 && (
                <div className="text-right text-[11px] font-semibold">
                  <span className={delta > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                    Selisih: {delta > 0 ? `+${formatRupiah(delta)}` : `-${formatRupiah(Math.abs(delta))}`}
                  </span>
                </div>
              )}
            </div>

            {/* Optional Metadata Toggle */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowMeta((v) => !v)}
                className="w-full px-3 py-2.5 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-between cursor-pointer"
              >
                <span>Ubah Info Surat &amp; Pengesahan (Opsional)</span>
                {showMeta ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showMeta && (
                <div className="p-3 bg-white space-y-2.5 border-t border-slate-200 text-xs">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 block">Nomor Surat</label>
                    <input
                      type="text"
                      value={nomor}
                      onChange={(e) => setNomor(e.target.value)}
                      required
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono bg-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 block">Bulan</label>
                      <select
                        value={bulan}
                        onChange={(e) => setBulan(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-emerald-500"
                      >
                        {BULAN_NAMES.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 block">Tahun</label>
                      <input
                        type="number"
                        min="2020"
                        max="2100"
                        value={tahun}
                        onChange={(e) => setTahun(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 block">Kota</label>
                    <input
                      type="text"
                      value={kota}
                      onChange={(e) => setKota(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 block">Ketua RQ</label>
                      <input
                        type="text"
                        value={ketuaRQ}
                        onChange={(e) => setKetuaRQ(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 block">Bendahara RQ</label>
                      <input
                        type="text"
                        value={bendaharaRQ}
                        onChange={(e) => setBendaharaRQ(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 block">Ketua Yayasan</label>
                      <input
                        type="text"
                        value={ketuaYayasan}
                        onChange={(e) => setKetuaYayasan(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-3 mt-3 border-t border-slate-200 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Perubahan RAB'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
