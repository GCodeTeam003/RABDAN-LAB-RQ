import React, { useState, useEffect } from 'react';
import {
  X,
  MessageCircle,
  Share2,
  FileText,
  FileSpreadsheet,
  Smartphone,
  Download,
  ExternalLink,
  CheckCircle2,
  Info,
} from 'lucide-react';
import {
  formatFileSize,
  canShareFile,
  buildWhatsAppSendUrl,
} from '../utils/whatsapp';

export interface WhatsAppSharePayload {
  type: 'LAB' | 'RAB' | 'EXCEL_TRANSAKSI';
  title: string;
  blob: Blob;
  url: string;
  filename: string;
  mimeType?: string;
  fileFormatLabel?: string;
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
  const [isSharingNative, setIsSharingNative] = useState<boolean>(false);
  const [nativeShareRejected, setNativeShareRejected] = useState<boolean>(false);
  const [hasDownloaded, setHasDownloaded] = useState<boolean>(false);

  useEffect(() => {
    setNativeShareRejected(false);
    setHasDownloaded(false);
    setIsSharingNative(false);
  }, [payload?.filename, payload?.url]);

  if (!payload) return null;

  const isExcel = payload.type === 'EXCEL_TRANSAKSI';
  const fileKindLabel = isExcel ? 'Excel' : 'PDF';
  const mimeType = payload.mimeType || 'application/pdf';
  const formatBadge = payload.fileFormatLabel || (isExcel ? 'Format .xlsx' : 'Kertas F4');
  const supportsFileShare = canShareFile(payload.blob, payload.filename, mimeType);
  const showDirectShare = supportsFileShare && !nativeShareRejected;
  const waUrl = buildWhatsAppSendUrl('', payload.defaultMessage);

  const handleDownloadFile = () => {
    if (!payload.url) return;
    const link = document.createElement('a');
    link.href = payload.url;
    link.download = payload.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setHasDownloaded(true);
    onNotify(
      `✅ File ${fileKindLabel} disimpan (${payload.filename}). Klik Buka WhatsApp untuk melampirkan.`,
      'success'
    );
  };

  const handleNativeFileShare = async () => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      setNativeShareRejected(true);
      return;
    }

    setIsSharingNative(true);
    try {
      const shareFile = new File([payload.blob], payload.filename, {
        type: mimeType,
      });
      await navigator.share({
        title: payload.title,
        text: payload.defaultMessage,
        files: [shareFile],
      });
      onNotify(`✅ File ${fileKindLabel} (${payload.filename}) siap dikirim ke WhatsApp!`, 'success');
      onClose();
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return;
      }
      // Browser blocked direct attachment (e.g. Chrome Android blocking .xlsx): switch cleanly to 2-step download + WA
      setNativeShareRejected(true);
    } finally {
      setIsSharingNative(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-share-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-slate-200 bg-emerald-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-green-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="wa-share-title" className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Kirim {fileKindLabel} ke WhatsApp
              </h3>
              <p className="text-[11px] text-slate-600 truncate">{payload.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal WhatsApp"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* Generated File Card */}
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              {isExcel ? <FileSpreadsheet className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800 truncate">{payload.filename}</p>
              <p className="text-[11px] text-slate-500">
                Siap dikirim · {formatFileSize(payload.blob.size)} · {formatBadge}
              </p>
            </div>
          </div>

          {showDirectShare ? (
            /* Direct File Share Option (Supported devices/browsers e.g. PDF on Android Chrome, Excel on Safari iOS) */
            <div className="p-3.5 rounded-xl bg-green-50 border border-green-200 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-green-900">
                <Smartphone className="w-4 h-4 text-green-700 shrink-0" />
                <span>Kirim File {fileKindLabel} Langsung</span>
              </div>
              <button
                type="button"
                disabled={isSharingNative}
                onClick={handleNativeFileShare}
                className="w-full min-h-[44px] py-2.5 px-4 bg-green-600 hover:bg-green-700 text-white font-bold rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>
                  {isSharingNative ? 'Membuka Share...' : `Kirim File ${fileKindLabel} Langsung`}
                </span>
              </button>
            </div>
          ) : (
            /* Reliable 2-Step Download + WhatsApp Workflow (e.g. .xlsx on Chrome Android or Desktop) */
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
              <div className="flex items-start gap-2 text-[11px] sm:text-xs text-slate-700 leading-relaxed">
                <Info className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  {isExcel
                    ? 'Browser Chrome membatasi lampiran file .xlsx secara langsung. Simpan file dulu ke HP/komputer, lalu buka WhatsApp untuk melampirkan filenya.'
                    : 'Browser ini belum mendukung lampiran file langsung. Simpan file dulu, lalu buka WhatsApp untuk melampirkan filenya.'}
                </span>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleDownloadFile}
                  className={`w-full min-h-[44px] py-2.5 px-4 font-bold rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                    hasDownloaded
                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300 hover:bg-emerald-200/70'
                      : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  }`}
                >
                  {hasDownloaded ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {hasDownloaded
                      ? `1. File ${fileKindLabel} Tersimpan (Unduh Lagi)`
                      : `1. Unduh File ${fileKindLabel} (${isExcel ? '.xlsx' : '.pdf'})`}
                  </span>
                </button>

                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`w-full min-h-[44px] py-2.5 px-4 font-bold rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                    hasDownloaded
                      ? 'bg-green-600 hover:bg-green-700 text-white'
                      : 'bg-white hover:bg-green-50 text-green-800 border border-green-300'
                  }`}
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>2. Buka WhatsApp &amp; Lampirkan File</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
