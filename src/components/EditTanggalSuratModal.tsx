import React, { useState, useEffect } from 'react';
import { X, Calendar, Check, ExternalLink, RefreshCw, FileText, Sparkles } from 'lucide-react';
import { LABRecord, RABRecord } from '../types';
import { formatTanggalIndonesia, formatTanggalSurat, BULAN_NAMES } from '../utils/formatters';

interface EditTanggalSuratModalProps {
  isOpen: boolean;
  onClose: () => void;
  target: {
    type: 'LAB' | 'RAB';
    item: LABRecord | RABRecord;
  } | null;
  onSave: (
    type: 'LAB' | 'RAB',
    updatedItem: LABRecord | RABRecord,
    openPDFNow?: boolean
  ) => Promise<{ pdfUrl?: string } | void>;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const EditTanggalSuratModal: React.FC<EditTanggalSuratModalProps> = ({
  isOpen,
  onClose,
  target,
  onSave,
  onNotify,
}) => {
  const [tanggal, setTanggal] = useState<string>('');
  const [kota, setKota] = useState<string>('Kibang Budi Jaya');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [generatedPdfUrl, setGeneratedPdfUrl] = useState<string | null>(null);

  useEffect(() => {
    if (target && target.item) {
      setTanggal(target.item.tanggal || new Date().toISOString().split('T')[0]);
      setKota(target.item.kota || 'Kibang Budi Jaya');
      setGeneratedPdfUrl(null);
    }
  }, [target, isOpen]);

  if (!isOpen || !target) return null;

  const { type, item } = target;

  // Shortcuts calculation based on target item period
  const handleSetToday = () => {
    setTanggal(new Date().toISOString().split('T')[0]);
  };

  const handleSetMonthFirst = () => {
    try {
      const mIdx = BULAN_NAMES.findIndex(
        (b) => b.toLowerCase() === (item.bulan || '').toLowerCase()
      );
      const monthNum = mIdx >= 0 ? mIdx + 1 : 1;
      const paddedMonth = String(monthNum).padStart(2, '0');
      const year = item.tahun || new Date().getFullYear();
      setTanggal(`${year}-${paddedMonth}-01`);
    } catch {
      handleSetToday();
    }
  };

  const handleSetMonthLast = () => {
    try {
      const mIdx = BULAN_NAMES.findIndex(
        (b) => b.toLowerCase() === (item.bulan || '').toLowerCase()
      );
      const monthNum = mIdx >= 0 ? mIdx + 1 : 1;
      const year = item.tahun || new Date().getFullYear();
      // day 0 of next month is the last day of current month
      const lastDay = new Date(year, monthNum, 0).getDate();
      const paddedMonth = String(monthNum).padStart(2, '0');
      const paddedDay = String(lastDay).padStart(2, '0');
      setTanggal(`${year}-${paddedMonth}-${paddedDay}`);
    } catch {
      handleSetToday();
    }
  };

  const handleSubmit = async (openPdf: boolean) => {
    if (!tanggal) {
      onNotify('Silakan pilih tanggal surat terlebih dahulu.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const updatedItem = {
        ...item,
        tanggal: tanggal.trim(),
        kota: kota.trim() || 'Kibang Budi Jaya',
      };

      const result = await onSave(type, updatedItem, openPdf);
      if (result && result.pdfUrl) {
        setGeneratedPdfUrl(result.pdfUrl);
      } else if (!openPdf) {
        onClose();
      }
    } catch (err: any) {
      onNotify('Gagal menyimpan perubahan tanggal: ' + (err.message || ''), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const previewString = formatTanggalSurat(kota, tanggal);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-100 space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold shrink-0">
              <Calendar className="w-5 h-5 text-amber-700" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Ubah Tanggal PDF Surat {type}
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                {item.nomor} &bull; {item.bulan} {item.tahun}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Info Box */}
        <div className="p-3 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 text-xs text-amber-950 space-y-1">
          <div className="font-bold flex items-center gap-1.5 text-amber-900">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>Keterangan Penyesuaian Tanggal:</span>
          </div>
          <p className="text-[11px] text-slate-700 leading-relaxed">
            Tanggal ini akan langsung tercetak pada dokumen PDF resmi di lembar tanda tangan (Ketua, Bendahara, &amp; Yayasan) serta otomatis tersimpan permanen di database.
          </p>
        </div>

        {/* Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit(false);
          }}
          className="space-y-3.5"
        >
          {/* Input Tanggal */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs font-bold text-slate-700">
              <span>Pilih Tanggal Surat Baru:</span>
              <span className="text-[11px] text-slate-400 font-normal">Format: YYYY-MM-DD</span>
            </label>
            <input
              type="date"
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold bg-white focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
            />

            {/* Quick shortcuts */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] text-slate-400 font-medium">Pintasan:</span>
              <button
                type="button"
                onClick={handleSetMonthFirst}
                className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold transition-colors cursor-pointer"
              >
                Tgl 1 Awal Bulan
              </button>
              <button
                type="button"
                onClick={handleSetMonthLast}
                className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold transition-colors cursor-pointer"
              >
                Akhir Bulan
              </button>
              <button
                type="button"
                onClick={handleSetToday}
                className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold transition-colors cursor-pointer"
              >
                Hari Ini
              </button>
            </div>
          </div>

          {/* Input Kota */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700">Kota Surat</label>
            <input
              type="text"
              value={kota}
              onChange={(e) => setKota(e.target.value)}
              placeholder="Kibang Budi Jaya"
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          {/* Live Preview on Document */}
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
              Pratinjau Tertulis di PDF:
            </span>
            <div className="font-serif italic font-bold text-xs sm:text-sm text-slate-800">
              &ldquo;{previewString}&rdquo;
            </div>
            <div className="text-[10px] text-slate-400">
              Tertera di atas tanda tangan pimpinan &amp; bendahara.
            </div>
          </div>

          {/* If new PDF was generated and ready */}
          {generatedPdfUrl && (
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-2">
              <div className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>Dokumen PDF Baru Berhasil Dibuat!</span>
              </div>
              <a
                href={generatedPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>🔗 Buka Dokumen PDF Sekarang</span>
              </a>
            </div>
          )}

          {/* Action buttons */}
          <div className="pt-2 flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="py-2.5 px-4 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-colors cursor-pointer order-3 sm:order-1"
            >
              Tutup
            </button>

            <button
              type="button"
              onClick={() => handleSubmit(false)}
              disabled={isSaving || !tanggal}
              className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer order-2"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Tanggal'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSubmit(true)}
              disabled={isSaving || !tanggal}
              className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer order-1 sm:order-3"
            >
              {isSaving ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>{isSaving ? 'Menyimpan...' : 'Simpan & Buka PDF'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
