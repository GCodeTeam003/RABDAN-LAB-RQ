import React, { useState, useEffect } from 'react';
import { X, Coins, Check } from 'lucide-react';
import { LABRecord } from '../types';
import { formatRupiah, parseNumber } from '../utils/formatters';

interface EditSaldoAwalModalProps {
  isOpen: boolean;
  onClose: () => void;
  lab: LABRecord | null;
  onSave: (lab: LABRecord, newSaldoAwal: number) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const EditSaldoAwalModal: React.FC<EditSaldoAwalModalProps> = ({
  isOpen,
  onClose,
  lab,
  onSave,
  onNotify,
}) => {
  const [saldoAwalInput, setSaldoAwalInput] = useState<string>('0');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen && lab) {
      setSaldoAwalInput(String(Math.round(Number(lab.saldoAwal) || 0)));
    }
  }, [isOpen, lab]);

  if (!isOpen || !lab) return null;

  const trimmed = saldoAwalInput.trim();
  const parsedSaldoAwal = trimmed === '' || trimmed === '-' ? 0 : Math.round(parseNumber(trimmed));
  const isNegative = parsedSaldoAwal < 0 || trimmed.startsWith('-');
  const totalMasuk = Number(lab.totalMasuk) || 0;
  const totalKeluar = Number(lab.totalKeluar) || 0;
  const projectedSaldoAkhir = parsedSaldoAwal + totalMasuk - totalKeluar;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed || trimmed === '-') {
      onNotify('Silakan masukkan nominal Saldo Awal (isi 0 jika tidak ada).', 'error');
      return;
    }
    if (!Number.isFinite(parsedSaldoAwal)) {
      onNotify('Nominal Saldo Awal tidak valid.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      await onSave(lab, parsedSaldoAwal);
      onClose();
    } catch (err: any) {
      onNotify('Gagal memperbarui Saldo Awal: ' + (err.message || 'Error'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-saldo-awal-title"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-100 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="edit-saldo-awal-title" className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Ubah Saldo Awal LAB
              </h3>
              <p className="text-[11px] text-slate-500 font-mono truncate">
                {lab.bulan} {lab.tahun} · {lab.nomor}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal ubah saldo awal"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="edit-lab-saldo-awal" className="text-xs font-bold text-slate-700">
                Saldo Awal Kas (Rp)
              </label>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setSaldoAwalInput(String(Math.abs(parsedSaldoAwal)))}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    !isNegative ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  + Positif / 0
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const absVal = Math.abs(parsedSaldoAwal);
                    setSaldoAwalInput(absVal > 0 ? `-${absVal}` : '-');
                  }}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    isNegative ? 'bg-rose-600 text-white shadow-2xs' : 'text-slate-600 hover:text-rose-700'
                  }`}
                >
                  − Minus
                </button>
              </div>
            </div>

            <input
              type="text"
              inputMode="numeric"
              id="edit-lab-saldo-awal"
              value={saldoAwalInput}
              onChange={(e) => {
                const sanitized = e.target.value.replace(/[^0-9-]/g, '');
                const normalized = sanitized.startsWith('-')
                  ? '-' + sanitized.slice(1).replace(/-/g, '')
                  : sanitized.replace(/-/g, '');
                setSaldoAwalInput(normalized);
              }}
              placeholder="0 atau -961000"
              required
              className={`w-full px-3.5 py-3 rounded-xl border text-sm sm:text-base font-bold bg-white focus:outline-none focus:ring-2 tabular-nums ${
                isNegative
                  ? 'border-rose-300 text-rose-700 focus:border-rose-500 focus:ring-rose-500/20'
                  : 'border-slate-300 text-slate-900 focus:border-emerald-500 focus:ring-emerald-500/20'
              }`}
            />
            <p className="text-[11px] text-slate-400">
              Mendukung angka minus (defisit kas bulan sebelumnya), misal: -961000.
            </p>
          </div>

          {/* Projection Preview */}
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Saldo Awal Baru:</span>
              <strong className={`tabular-nums ${parsedSaldoAwal < 0 ? 'text-rose-700' : 'text-slate-900'}`}>
                {formatRupiah(parsedSaldoAwal)}
              </strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 whitespace-nowrap">Mutasi Kas:</span>
              <span className="text-slate-700 font-semibold tabular-nums text-right">
                +{formatRupiah(totalMasuk)} / −{formatRupiah(totalKeluar)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-slate-200">
              <span className="font-bold text-slate-700">Proyeksi Saldo Akhir:</span>
              <strong className={`tabular-nums ${projectedSaldoAkhir < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                {formatRupiah(projectedSaldoAkhir)}
              </strong>
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Saldo Awal'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
