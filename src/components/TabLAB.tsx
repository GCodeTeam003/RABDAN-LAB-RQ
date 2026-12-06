import React, { useState, useEffect } from 'react';
import {
  BULAN_NAMES,
  formatNomorSurat,
  formatRupiah,
  parseNumber,
} from '../utils/formatters';
import { LABRecord } from '../types';
import { generateLABPDFBlob, validateLABPeriodForExport } from '../services/pdfGenerator';
import { Sparkles, ExternalLink, FileText, Calendar } from 'lucide-react';

interface TabLABProps {
  labList: LABRecord[];
  onSubmitLAB: (data: Omit<LABRecord, 'id' | 'totalMasuk' | 'totalKeluar' | 'saldoAkhir' | 'trxCount' | 'hasLink'>) => Promise<LABRecord>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onSwitchToTransaksi: () => void;
  onEditTanggalLAB?: (lab: LABRecord) => void;
}

export const TabLAB: React.FC<TabLABProps> = ({
  labList,
  onSubmitLAB,
  onNotify,
  onSwitchToTransaksi,
  onEditTanggalLAB,
}) => {
  const now = new Date();
  const currentMonthName = BULAN_NAMES[now.getMonth()];
  const currentYear = now.getFullYear();

  const [bulan, setBulan] = useState<string>(currentMonthName);
  const [tahun, setTahun] = useState<number>(currentYear);
  const [nomor, setNomor] = useState<string>('');
  const [tanggal, setTanggal] = useState<string>(now.toISOString().split('T')[0]);
  const [kota, setKota] = useState<string>('Kibang Budi Jaya');
  const [ketuaRQ, setKetuaRQ] = useState<string>('AL MUTAQIN');
  const [bendaharaRQ, setBendaharaRQ] = useState<string>('HAMIDAH FAUZIYAH');
  const [saldoAwal, setSaldoAwal] = useState<string>('0');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [resultCard, setResultCard] = useState<{
    show: boolean;
    msg: string;
    pdfUrl?: string;
    lab?: LABRecord;
  }>({ show: false, msg: '' });

  // Auto-generate Nomor Surat whenever bulan, tahun, or labList changes
  useEffect(() => {
    if (bulan && tahun) {
      // Find highest existing sequence for the same year/month or length + 1
      const countForPeriod = labList.filter((l) => l.tahun === Number(tahun)).length;
      const autoNum = formatNomorSurat(countForPeriod + 1, bulan, tahun);
      setNomor(autoNum);
    }
  }, [bulan, tahun, labList]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulan.trim() || !tahun || Number(tahun) <= 0) {
      onNotify('Silakan pilih periode bulan dan tahun LAB terlebih dahulu.', 'error');
      return;
    }
    if (!nomor.trim()) {
      onNotify('Nomor surat tidak boleh kosong', 'error');
      return;
    }

    const trimmedSaldo = String(saldoAwal).trim();
    if (!trimmedSaldo || trimmedSaldo === '-') {
      onNotify('Silakan isi nominal Saldo Awal Kas (isi 0 jika kosong).', 'error');
      return;
    }
    const parsedSaldoAwal = Math.round(parseNumber(trimmedSaldo));
    if (!Number.isFinite(parsedSaldoAwal)) {
      onNotify('Nominal Saldo Awal Kas tidak valid.', 'error');
      return;
    }

    setIsSubmitting(true);
    setResultCard({ show: false, msg: '' });

    try {
      const created = await onSubmitLAB({
        nomor: nomor.trim(),
        bulan,
        tahun: Number(tahun),
        tanggal,
        kota: kota.trim(),
        ketuaRQ: ketuaRQ.trim(),
        bendaharaRQ: bendaharaRQ.trim(),
        saldoAwal: parsedSaldoAwal,
      });

      const msg = `LAB periode ${bulan} ${tahun} berhasil disimpan!`;
      onNotify(msg, 'success');

      // Generate PDF preview
      const periodErr = validateLABPeriodForExport(created);
      if (periodErr) {
        onNotify(periodErr, 'error');
        return;
      }
      const pdf = generateLABPDFBlob(created, []);
      setResultCard({
        show: true,
        msg,
        pdfUrl: pdf.url,
        lab: created,
      });
    } catch (err: any) {
      onNotify('Gagal menyimpan LAB: ' + (err.message || 'Error'), 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <form onSubmit={handleSubmit} className="bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200 space-y-4">
        {/* Nomor Surat with Auto badge */}
        <div className="space-y-1">
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <span>Nomor Surat FIA</span>
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700">
              <Sparkles className="w-3 h-3" /> auto
            </span>
          </label>
          <input
            type="text"
            id="lab-nomor"
            value={nomor}
            onChange={(e) => setNomor(e.target.value)}
            required
            className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm sm:text-base font-mono bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />
          <small className="block text-[11px] text-slate-400">
            Format: <code className="bg-slate-100 text-slate-600 px-1 py-0.5 rounded text-[10px]">nomor/YMU/RQ/bulan_romawi/tahun</code>
          </small>
        </div>

        {/* Bulan & Tahun */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700">Bulan</label>
            <select
              id="lab-bulan"
              value={bulan}
              onChange={(e) => setBulan(e.target.value)}
              required
              className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm sm:text-base bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            >
              {BULAN_NAMES.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700">Tahun</label>
            <input
              type="number"
              id="lab-tahun"
              value={tahun}
              onChange={(e) => setTahun(Number(e.target.value))}
              min="2020"
              max="2100"
              required
              className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm sm:text-base bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        {/* Tanggal Surat */}
        <div className="space-y-1">
          <label className="text-xs font-bold text-slate-700">Tanggal Surat</label>
          <input
            type="date"
            id="lab-tanggal"
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            required
            className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm sm:text-base bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>

        {/* Kota */}
        <div className="space-y-1">
          <label className="text-xs font-bold text-slate-700">Kota</label>
          <input
            type="text"
            id="lab-kota"
            value={kota}
            onChange={(e) => setKota(e.target.value)}
            required
            className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm sm:text-base bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>

        {/* Ketua RQ & Bendahara RQ */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700">Ketua RQ</label>
            <input
              type="text"
              id="lab-ketuaRQ"
              value={ketuaRQ}
              onChange={(e) => setKetuaRQ(e.target.value)}
              placeholder="AL MUTAQIN"
              required
              className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm sm:text-base bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700">Bendahara RQ</label>
            <input
              type="text"
              id="lab-bendaharaRQ"
              value={bendaharaRQ}
              onChange={(e) => setBendaharaRQ(e.target.value)}
              placeholder="HAMIDAH FAUZIYAH"
              required
              className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm sm:text-base bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        {/* Saldo Awal (mendukung surplus/0 maupun minus/defisit) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="lab-saldoAwal" className="text-xs font-bold text-slate-700">
              Saldo Awal Kas (Rp)
            </label>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => {
                  const absVal = Math.abs(Math.round(parseNumber(saldoAwal)));
                  setSaldoAwal(String(absVal));
                }}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  parseNumber(saldoAwal) >= 0 && !String(saldoAwal).trim().startsWith('-')
                    ? 'bg-white text-emerald-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                + Positif / 0
              </button>
              <button
                type="button"
                onClick={() => {
                  const raw = String(saldoAwal).trim();
                  if (!raw || raw === '0') {
                    setSaldoAwal('-');
                    return;
                  }
                  const absVal = Math.abs(Math.round(parseNumber(raw)));
                  setSaldoAwal(absVal > 0 ? `-${absVal}` : '-');
                }}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  parseNumber(saldoAwal) < 0 || String(saldoAwal).trim().startsWith('-')
                    ? 'bg-rose-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-rose-700'
                }`}
              >
                − Minus
              </button>
            </div>
          </div>
          <input
            type="text"
            inputMode="numeric"
            id="lab-saldoAwal"
            value={saldoAwal}
            onChange={(e) => {
              const sanitized = e.target.value.replace(/[^0-9-]/g, '');
              // Allow leading minus only
              const normalized = sanitized.startsWith('-')
                ? '-' + sanitized.slice(1).replace(/-/g, '')
                : sanitized.replace(/-/g, '');
              setSaldoAwal(normalized);
            }}
            placeholder="0 atau -961000"
            required
            className={`w-full px-3.5 py-3 rounded-xl border text-sm sm:text-base font-semibold bg-white focus:outline-none focus:ring-2 tabular-nums ${
              parseNumber(saldoAwal) < 0 || String(saldoAwal).trim().startsWith('-')
                ? 'border-rose-300 text-rose-700 focus:border-rose-500 focus:ring-rose-500/20'
                : 'border-slate-300 text-slate-900 focus:border-emerald-500 focus:ring-emerald-500/20'
            }`}
          />
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
            <small className="text-slate-400">
              Saldo penutupan bulan sebelumnya (bisa bernilai minus, misal -961000)
            </small>
            <span
              className={`font-bold tabular-nums ${
                parseNumber(saldoAwal) < 0 ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              Pratinjau: {formatRupiah(parseNumber(saldoAwal))}
            </span>
          </div>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full min-h-[48px] py-3 px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold rounded-xl shadow-xs transition-colors disabled:opacity-50 flex items-center justify-center gap-2 text-sm sm:text-base cursor-pointer"
        >
          <span>{isSubmitting ? '⏳ Menyimpan LAB...' : '💾 Simpan LAB'}</span>
        </button>
      </form>

      {/* Result Card */}
      {resultCard.show && (
        <div className="bg-white p-4 sm:p-5 rounded-2xl border-l-4 border-emerald-500 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-800">✅ {resultCard.msg}</h3>
          <p className="text-xs text-slate-600">
            LAB telah tersimpan di database. Anda sekarang dapat mulai memasukkan mutasi kas di tab Transaksi atau melihat dokumen PDF.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {resultCard.pdfUrl && (
              <a
                href={resultCard.pdfUrl}
                download={
                  resultCard.lab
                    ? `LAB_RQ_Ulul_Azmi_${resultCard.lab.bulan}_${resultCard.lab.tahun}.pdf`
                    : 'LAB_RQ_Ulul_Azmi.pdf'
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors min-h-[42px]"
              >
                <ExternalLink className="w-4 h-4" />
                <span>📥 Unduh / Buka PDF LAB</span>
              </a>
            )}
            {resultCard.lab && onEditTanggalLAB && (
              <button
                type="button"
                onClick={() => onEditTanggalLAB(resultCard.lab!)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold rounded-lg shadow-2xs transition-colors min-h-[42px] cursor-pointer"
                title="Ubah Tanggal Surat pada PDF LAB"
              >
                <Calendar className="w-4 h-4 text-amber-700" />
                <span>📅 Ubah Tanggal PDF</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSwitchToTransaksi}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors min-h-[42px]"
            >
              <FileText className="w-4 h-4" />
              <span>💰 Mulai Input Transaksi</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
