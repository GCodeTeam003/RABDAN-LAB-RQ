import React, { useState, useEffect } from 'react';
import {
  X,
  MessageCircle,
  Download,
  Share2,
  Copy,
  Check,
  FileText,
  Smartphone,
  ExternalLink,
} from 'lucide-react';
import {
  WA_LAST_PHONE_KEY,
  formatWhatsAppPhone,
  formatFileSize,
  buildWhatsAppSendUrl,
  canSharePDFFile,
} from '../utils/whatsapp';
import { downloadPDFFile } from '../services/pdfGenerator';

export interface WhatsAppSharePayload {
  type: 'LAB' | 'RAB';
  title: string;
  blob: Blob;
  url: string;
  filename: string;
  defaultMessage: string;
}

interface WhatsAppShareModalProps {
  payload: WhatsAppSharePayload | null;
  onClose: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const WhatsAppShareModal: React.FC<WhatsAppShareModalProps> = ({
  payload,
  onClose,
  onNotify,
}) => {
  const [phone, setPhone] = useState<string>(() => {
    try {
      return localStorage.getItem(WA_LAST_PHONE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [message, setMessage] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [isSharingNative, setIsSharingNative] = useState<boolean>(false);

  useEffect(() => {
    if (payload) {
      setMessage(payload.defaultMessage);
      setCopied(false);
    }
  }, [payload]);

  if (!payload) return null;

  const normalizedPhone = formatWhatsAppPhone(phone);
  const waUrl = buildWhatsAppSendUrl(phone, message);
  const supportsFileShare = canSharePDFFile(payload.blob, payload.filename);

  const handlePhoneChange = (val: string) => {
    setPhone(val);
    try {
      localStorage.setItem(WA_LAST_PHONE_KEY, val);
    } catch {}
  };

  const handleNativeFileShare = async () => {
    setIsSharingNative(true);
    try {
      const pdfFile = new File([payload.blob], payload.filename, {
        type: 'application/pdf',
      });
      await navigator.share({
        title: payload.title,
        text: message,
        files: [pdfFile],
      });
      onNotify(`✅ File PDF (${payload.filename}) siap dikirim via WhatsApp!`, 'success');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return;
      }
      // Fallback: download file directly so user can attach it
      downloadPDFFile(payload.url, payload.filename);
      onNotify(
        'Perangkat/browser ini membatasi lampiran otomatis. File PDF sudah diunduh—silakan klik "Unduh PDF & Buka WhatsApp" di bawah.',
        'error'
      );
    } finally {
      setIsSharingNative(false);
    }
  };

  const handleDownloadAndOpenWA = () => {
    downloadPDFFile(payload.url, payload.filename);
    onNotify(
      `✅ File ${payload.filename} diunduh & WhatsApp dibuka. Silakan lampirkan file PDF yang baru terunduh!`,
      'success'
    );
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      onNotify('📋 Pesan ringkasan disalin ke clipboard.', 'success');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      onNotify('Gagal menyalin pesan ke clipboard.', 'error');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-share-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-slate-200 bg-emerald-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-green-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="wa-share-title" className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Kirim PDF ke WhatsApp
              </h3>
              <p className="text-[11px] text-slate-600 truncate">{payload.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal WhatsApp"
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Generated PDF File Card */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800 truncate">{payload.filename}</p>
                <p className="text-[11px] text-slate-500">
                  Siap dikirim • {formatFileSize(payload.blob.size)} • Kertas F4
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                downloadPDFFile(payload.url, payload.filename);
                onNotify(`✅ Mengunduh ${payload.filename}`, 'success');
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh</span>
            </button>
          </div>

          {/* Native Share Sheet (Mobile / Supported Browsers — attaches real PDF file directly) */}
          {supportsFileShare && (
            <div className="p-3 rounded-xl bg-green-50 border border-green-200 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-green-900">
                <Smartphone className="w-3.5 h-3.5 text-green-700" />
                <span>Kirim File PDF Langsung (HP / Browser Mendukung)</span>
              </div>
              <button
                type="button"
                disabled={isSharingNative}
                onClick={handleNativeFileShare}
                className="w-full py-2.5 px-3 bg-green-600 hover:bg-green-700 text-white font-bold rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>
                  {isSharingNative ? 'Membuka Share...' : 'Bagikan Langsung File PDF ke WhatsApp'}
                </span>
              </button>
            </div>
          )}

          {/* Recipient WhatsApp Phone */}
          <div className="space-y-1.5">
            <label
              htmlFor="wa-phone-input"
              className="block text-xs font-bold text-slate-700"
            >
              Nomor WhatsApp Tujuan (Opsional)
            </label>
            <input
              id="wa-phone-input"
              type="tel"
              value={phone}
              onChange={(e) => handlePhoneChange(e.target.value)}
              placeholder="Contoh: 081234567890 atau kosongkan untuk pilih kontak"
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:border-green-500 focus:ring-2 focus:ring-green-500/20 bg-white"
            />
            <p className="text-[11px] text-slate-500">
              {normalizedPhone
                ? `Tujuan otomatis: +${normalizedPhone} (nomor tersimpan untuk kirim berikutnya)`
                : 'Kosongkan jika ingin memilih kontak atau grup langsung di WhatsApp.'}
            </p>
          </div>

          {/* Message Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="wa-message-input"
                className="block text-xs font-bold text-slate-700"
              >
                Pesan Pengantar WhatsApp
              </label>
              <button
                type="button"
                onClick={handleCopyMessage}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-emerald-700 cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Tersalin' : 'Salin Pesan'}</span>
              </button>
            </div>
            <textarea
              id="wa-message-input"
              rows={6}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:border-green-500 focus:ring-2 focus:ring-green-500/20 bg-slate-50 focus:bg-white font-sans leading-relaxed"
            />
          </div>

          {/* Primary Action: Download PDF + Open WhatsApp */}
          <div className="space-y-2 pt-1">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleDownloadAndOpenWA}
              className="w-full py-2.5 px-4 bg-green-600 hover:bg-green-700 text-white font-bold rounded-xl text-xs sm:text-sm shadow-sm transition-colors flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Unduh PDF &amp; Buka WhatsApp</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
            <p className="text-[11px] text-slate-500 text-center leading-snug">
              Klik tombol di atas untuk mengunduh file PDF sekaligus membuka chat WhatsApp dengan pesan ringkasan otomatis.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
