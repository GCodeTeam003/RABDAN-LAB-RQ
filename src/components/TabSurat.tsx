import React, { useState } from 'react';
import { CalendarDays, FileSpreadsheet } from 'lucide-react';
import { LABRecord, RABRecord } from '../types';
import { TabLAB } from './TabLAB';
import { TabRAB } from './TabRAB';

interface TabSuratProps {
  labList: LABRecord[];
  rabList: RABRecord[];
  onSubmitLAB: (
    data: Omit<LABRecord, 'id' | 'totalMasuk' | 'totalKeluar' | 'saldoAkhir' | 'trxCount' | 'hasLink'>
  ) => Promise<LABRecord>;
  onSubmitRAB: (data: Omit<RABRecord, 'id' | 'hasLink'>) => Promise<RABRecord>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onSwitchToTransaksi: () => void;
  onEditTanggalLAB?: (lab: LABRecord) => void;
  onEditTanggalRAB?: (rab: RABRecord) => void;
  onEditRAB?: (rab: RABRecord) => void;
}

export const TabSurat: React.FC<TabSuratProps> = ({
  labList,
  rabList,
  onSubmitLAB,
  onSubmitRAB,
  onNotify,
  onSwitchToTransaksi,
  onEditTanggalLAB,
  onEditTanggalRAB,
  onEditRAB,
}) => {
  const [subTab, setSubTab] = useState<'lab' | 'rab'>('lab');

  return (
    <div className="space-y-4">
      {/* 2-Way Switcher: LAB & RAB inside Menu Surat */}
      <div
        role="tablist"
        aria-label="Pilih Jenis Surat"
        className="flex bg-white p-1.5 rounded-2xl shadow-xs border border-slate-200 gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'lab'}
          onClick={() => setSubTab('lab')}
          className={`flex-1 min-h-[44px] py-2 px-3 text-xs sm:text-sm font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'lab'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <CalendarDays className="w-4 h-4 shrink-0" />
          <span>Surat LAB ({labList.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'rab'}
          onClick={() => setSubTab('rab')}
          className={`flex-1 min-h-[44px] py-2 px-3 text-xs sm:text-sm font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'rab'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4 shrink-0" />
          <span>Surat RAB ({rabList.length})</span>
        </button>
      </div>

      {subTab === 'lab' ? (
        <TabLAB
          labList={labList}
          onSubmitLAB={onSubmitLAB}
          onNotify={onNotify}
          onSwitchToTransaksi={onSwitchToTransaksi}
          onEditTanggalLAB={onEditTanggalLAB}
        />
      ) : (
        <TabRAB
          rabList={rabList}
          onSubmitRAB={onSubmitRAB}
          onNotify={onNotify}
          onEditTanggalRAB={onEditTanggalRAB}
          onEditRAB={onEditRAB}
        />
      )}
    </div>
  );
};
