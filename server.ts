import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
app.use(express.json({ limit: '2mb' }));

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'database.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

interface SheetConfig {
  spreadsheetName: string;
  spreadsheetId: string;
  webAppUrl: string;
  lastSyncedAt: string;
  autoSync: boolean;
}

interface DatabaseSchema {
  sheetConfig: SheetConfig;
  labList: any[];
  rabList: any[];
  transaksiList: any[];
}

const DEFAULT_DB: DatabaseSchema = {
  sheetConfig: {
    spreadsheetName: 'Database Keuangan RQ Ulul Azmi (RAB & LAB)',
    spreadsheetId: '',
    webAppUrl: '',
    lastSyncedAt: new Date().toISOString(),
    autoSync: true,
  },
  labList: [],
  transaksiList: [],
  rabList: [],
};

function readDb(): DatabaseSchema {
  try {
    if (!fs.existsSync(DB_FILE)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(DEFAULT_DB, null, 2), 'utf-8');
      return DEFAULT_DB;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading database file, using fallback:', err);
    return DEFAULT_DB;
  }
}

function writeDb(data: DatabaseSchema) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing database file:', err);
  }
}

// Background sync to Google Sheet webhook if available
async function syncToGoogleSheetWebhook(action: string, payload: any) {
  const db = readDb();
  const url = db.sheetConfig?.webAppUrl;
  if (!url || !url.startsWith('http')) return;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        data: payload,
        timestamp: new Date().toISOString(),
      }),
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const text = await res.text();
    if (text.includes('doPost')) {
      console.warn(`[Sync Webhook] Target Webhook script is missing doPost function!`);
    } else {
      console.log(`[Sync Webhook] Successfully sent ${action} to webhook`);
    }
  } catch (e) {
    console.warn(`[Sync Webhook] Webhook notice (${action}):`, (e as Error).message);
  }
}

// API Routes
app.get('/api/test-webhook', async (req: Request, res: Response) => {
  const db = readDb();
  const rawUrl = (req.query.url as string) || db.sheetConfig?.webAppUrl;
  const url = (rawUrl || '').trim();

  if (!url || !url.startsWith('http')) {
    res.json({ ok: false, message: 'URL Webhook Google Apps Script belum diisi.' });
    return;
  }

  // Pre-validate common user misconfigurations
  if (url.includes('docs.google.com/spreadsheets')) {
    res.json({
      ok: false,
      type: 'is_sheet_url',
      message: 'Tautan yang dimasukkan adalah tautan Google Spreadsheet, bukan endpoint Web App Google Apps Script. Buka tab "Metode 1: Google API" untuk menghubungkan spreadsheet tersebut, atau buat Web App Apps Script sesuai panduan di bawah.',
    });
    return;
  }

  if (url.includes('/edit')) {
    res.json({
      ok: false,
      type: 'is_editor_url',
      message: 'Tautan yang dimasukkan adalah URL editor kode Apps Script (/edit). Pastikan Anda klik "Terapkan (Deploy)" > "Penerapan baru (New deployment)" > Pilih "Aplikasi Web (Web App)" > Akses: "Siapa saja (Anyone)", lalu salin URL yang berakhiran "/exec".',
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ping', data: { test: true }, timestamp: new Date().toISOString() }),
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (resp.status === 404) {
      res.json({
        ok: false,
        message: 'Endpoint Webhook tidak ditemukan (Status 404). Pastikan URL berakhiran /exec dan penerapan Web App di Google Spreadsheet masih aktif.',
      });
      return;
    }

    if (resp.status === 401 || resp.status === 403) {
      res.json({
        ok: false,
        message: `Akses ke Web App ditolak (Status ${resp.status}). Saat menerapkan (Deploy) Web App di Google Apps Script, pastikan opsi "Yang memiliki akses (Who has access)" dipilih "Siapa saja (Anyone)".`,
      });
      return;
    }

    const bodyText = await resp.text();

    if (bodyText.includes('doPost')) {
      res.json({
        ok: false,
        type: 'missing_dopost',
        message: 'Google Apps Script yang Anda gunakan tidak memiliki fungsi doPost(). Silakan ganti kodenya di Apps Script spreadsheet Anda dengan script yang telah kami sediakan.',
      });
      return;
    }

    const lowerBody = bodyText.toLowerCase();
    if (
      bodyText.startsWith('<!DOCTYPE') ||
      bodyText.startsWith('<html') ||
      lowerBody.includes('the page cannot be found') ||
      lowerBody.includes('the page could not be found')
    ) {
      res.json({
        ok: false,
        message: 'Google mengembalikan halaman web HTML, bukan respon data JSON. Hal ini biasanya terjadi jika hak akses Web App belum disetel ke "Siapa saja (Anyone)" atau URL belum berupa link deployment publik /exec.',
      });
      return;
    }

    try {
      const parsed = JSON.parse(bodyText);
      if (parsed.ok) {
        res.json({ ok: true, message: 'Webhook Google Apps Script terhubung dengan sempurna dan siap menerima data otomatis!' });
        return;
      }
      if (parsed.message) {
        res.json({ ok: true, message: parsed.message });
        return;
      }
    } catch (_) {}

    res.json({
      ok: true,
      message: 'Koneksi ke server Google Apps Script berhasil dijangkau (Status ' + resp.status + ').',
    });
  } catch (e: any) {
    const errorMsg = e.name === 'AbortError'
      ? 'Koneksi timeout setelah 12 detik. Server Apps Script membutuhkan waktu terlalu lama untuk merespon.'
      : e.message;
    res.json({
      ok: false,
      type: 'network_error',
      message: 'Gagal menghubungi URL Webhook: ' + errorMsg,
    });
  }
});

app.get('/api/status', (req: Request, res: Response) => {
  const db = readDb();
  res.json({
    ok: true,
    sheetConfig: db.sheetConfig,
    stats: {
      labCount: db.labList.length,
      rabCount: db.rabList.length,
      transaksiCount: db.transaksiList.length,
      lastSyncedAt: db.sheetConfig.lastSyncedAt,
    },
  });
});

app.get('/api/data', (req: Request, res: Response) => {
  const db = readDb();
  res.json({
    ok: true,
    labList: db.labList,
    rabList: db.rabList,
    transaksiList: db.transaksiList,
    sheetConfig: db.sheetConfig,
  });
});

app.post('/api/transaksi', async (req: Request, res: Response) => {
  const trx = req.body;
  if (!trx || !trx.idLAB) {
    res.status(400).json({ ok: false, message: 'Data transaksi tidak valid' });
    return;
  }

  const db = readDb();
  const newTrx = {
    ...trx,
    id: trx.id || 'trx-' + Date.now(),
    tag: String(trx.tag || '').trim().slice(0, 150),
    createdAt: trx.createdAt || new Date().toISOString(),
  };

  const existingIdx = db.transaksiList.findIndex((t) => t.id === newTrx.id);
  const oldLabId = existingIdx >= 0 ? db.transaksiList[existingIdx].idLAB : null;

  if (existingIdx >= 0) {
    db.transaksiList[existingIdx] = newTrx;
  } else {
    db.transaksiList = [newTrx, ...db.transaksiList];
  }

  // Recalculate target LAB(s)
  const labIdsToRecalc = Array.from(new Set([newTrx.idLAB, oldLabId].filter(Boolean)));
  let updatedLAB: any = null;

  labIdsToRecalc.forEach((labId) => {
    const labIdx = db.labList.findIndex((l) => l.id === labId);
    if (labIdx >= 0) {
      const currentLAB = db.labList[labIdx];
      const matching = db.transaksiList.filter((t) => t.idLAB === labId);
      const sumMasuk = matching.reduce((acc, t) => acc + (Number(t.masuk) || 0), 0);
      const sumKeluar = matching.reduce((acc, t) => acc + (Number(t.keluar) || 0), 0);
      const saldoAkhir = Number(currentLAB.saldoAwal) + sumMasuk - sumKeluar;

      const calcLab = {
        ...currentLAB,
        totalMasuk: sumMasuk,
        totalKeluar: sumKeluar,
        saldoAkhir,
        trxCount: matching.length,
      };
      db.labList[labIdx] = calcLab;
      if (labId === newTrx.idLAB) {
        updatedLAB = calcLab;
      }
    }
  });

  db.sheetConfig.lastSyncedAt = new Date().toISOString();
  writeDb(db);

  // Sync to Google Sheet in background
  syncToGoogleSheetWebhook(existingIdx >= 0 ? 'editTransaksi' : 'submitTransaksi', newTrx);

  res.json({ ok: true, transaksi: newTrx, updatedLAB });
});

app.put('/api/transaksi/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const updated = req.body;
  if (!updated || !updated.idLAB) {
    res.status(400).json({ ok: false, message: 'Data transaksi tidak valid' });
    return;
  }

  const db = readDb();
  const idx = db.transaksiList.findIndex((t) => t.id === id);
  if (idx === -1) {
    res.status(404).json({ ok: false, message: 'Transaksi tidak ditemukan' });
    return;
  }

  const oldTrx = db.transaksiList[idx];
  const oldLabId = oldTrx.idLAB;
  const newLabId = updated.idLAB;

  const savedTrx = {
    ...oldTrx,
    ...updated,
    id,
    tag: String(updated.tag ?? oldTrx.tag ?? '').trim().slice(0, 150),
    updatedAt: new Date().toISOString(),
  };
  db.transaksiList[idx] = savedTrx;

  let targetLAB: any = null;
  const labIdsToRecalc = Array.from(new Set([oldLabId, newLabId]));
  labIdsToRecalc.forEach((labId) => {
    const labIdx = db.labList.findIndex((l) => l.id === labId);
    if (labIdx >= 0) {
      const currentLAB = db.labList[labIdx];
      const matching = db.transaksiList.filter((t) => t.idLAB === labId);
      const sumMasuk = matching.reduce((acc, t) => acc + (Number(t.masuk) || 0), 0);
      const sumKeluar = matching.reduce((acc, t) => acc + (Number(t.keluar) || 0), 0);
      const saldoAkhir = Number(currentLAB.saldoAwal) + sumMasuk - sumKeluar;

      const calcLab = {
        ...currentLAB,
        totalMasuk: sumMasuk,
        totalKeluar: sumKeluar,
        saldoAkhir,
        trxCount: matching.length,
      };
      db.labList[labIdx] = calcLab;
      if (labId === newLabId) {
        targetLAB = calcLab;
      }
    }
  });

  db.sheetConfig.lastSyncedAt = new Date().toISOString();
  writeDb(db);

  syncToGoogleSheetWebhook('editTransaksi', savedTrx);

  res.json({ ok: true, transaksi: savedTrx, updatedLAB: targetLAB });
});

app.post('/api/lab', async (req: Request, res: Response) => {
  const lab = req.body;
  if (!lab || !lab.nomor || !lab.bulan) {
    res.status(400).json({ ok: false, message: 'Data LAB tidak valid' });
    return;
  }

  const db = readDb();
  const existingIdx = lab.id ? db.labList.findIndex((l) => l.id === lab.id) : -1;
  const existingLab = existingIdx >= 0 ? db.labList[existingIdx] : null;

  const newLAB = {
    ...(existingLab || {}),
    ...lab,
    id: lab.id || 'lab-' + Date.now(),
    totalMasuk: lab.totalMasuk !== undefined ? Number(lab.totalMasuk) : (existingLab?.totalMasuk || 0),
    totalKeluar: lab.totalKeluar !== undefined ? Number(lab.totalKeluar) : (existingLab?.totalKeluar || 0),
    saldoAkhir: lab.saldoAkhir !== undefined ? Number(lab.saldoAkhir) : (existingLab?.saldoAkhir !== undefined ? existingLab.saldoAkhir : Number(lab.saldoAwal) || 0),
    trxCount: lab.trxCount !== undefined ? lab.trxCount : (existingLab?.trxCount || 0),
    hasLink: true,
    createdAt: lab.createdAt || existingLab?.createdAt || new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    db.labList[existingIdx] = newLAB;
  } else {
    db.labList = [newLAB, ...db.labList];
  }

  db.sheetConfig.lastSyncedAt = new Date().toISOString();
  writeDb(db);

  syncToGoogleSheetWebhook(existingIdx >= 0 ? 'editLAB' : 'submitLAB', newLAB);

  res.json({ ok: true, lab: newLAB });
});

app.post('/api/rab', async (req: Request, res: Response) => {
  const rab = req.body;
  if (!rab || !rab.nomor || !rab.bulan) {
    res.status(400).json({ ok: false, message: 'Data RAB tidak valid' });
    return;
  }

  const db = readDb();
  const existingIdx = rab.id ? db.rabList.findIndex((r) => r.id === rab.id) : -1;
  const existingRab = existingIdx >= 0 ? db.rabList[existingIdx] : null;

  const cleanItems = Array.isArray(rab.items) ? rab.items : (existingRab?.items || []);
  const computedTotal =
    cleanItems.length > 0
      ? cleanItems.reduce((acc: number, it: any) => acc + (Number(it?.jumlah) || 0), 0)
      : Number(rab.total) || 0;

  const newRAB = {
    ...(existingRab || {}),
    ...rab,
    items: cleanItems,
    itemCount: cleanItems.length,
    total: computedTotal,
    id: rab.id || 'rab-' + Date.now(),
    hasLink: true,
    createdAt: rab.createdAt || existingRab?.createdAt || new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    db.rabList[existingIdx] = newRAB;
  } else {
    db.rabList = [newRAB, ...db.rabList];
  }

  db.sheetConfig.lastSyncedAt = new Date().toISOString();
  writeDb(db);

  syncToGoogleSheetWebhook(existingIdx >= 0 ? 'editRAB' : 'submitRAB', newRAB);

  res.json({ ok: true, rab: newRAB });
});

app.delete('/api/transaksi/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const db = readDb();
  const target = db.transaksiList.find((t) => t.id === id);
  if (!target) {
    res.status(404).json({ ok: false, message: 'Transaksi tidak ditemukan' });
    return;
  }

  db.transaksiList = db.transaksiList.filter((t) => t.id !== id);

  // Recalculate target LAB
  const labIdx = db.labList.findIndex((l) => l.id === target.idLAB);
  if (labIdx >= 0) {
    const currentLAB = db.labList[labIdx];
    const matching = db.transaksiList.filter((t) => t.idLAB === target.idLAB);
    const sumMasuk = matching.reduce((acc, t) => acc + (Number(t.masuk) || 0), 0);
    const sumKeluar = matching.reduce((acc, t) => acc + (Number(t.keluar) || 0), 0);
    const saldoAkhir = Number(currentLAB.saldoAwal) + sumMasuk - sumKeluar;

    db.labList[labIdx] = {
      ...currentLAB,
      totalMasuk: sumMasuk,
      totalKeluar: sumKeluar,
      saldoAkhir,
      trxCount: matching.length,
    };
  }

  db.sheetConfig.lastSyncedAt = new Date().toISOString();
  writeDb(db);

  syncToGoogleSheetWebhook('deleteTransaksi', { id });

  res.json({ ok: true });
});

app.delete('/api/lab/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const db = readDb();
  db.labList = db.labList.filter((l) => l.id !== id);
  db.transaksiList = db.transaksiList.filter((t) => t.idLAB !== id);
  db.sheetConfig.lastSyncedAt = new Date().toISOString();
  writeDb(db);

  syncToGoogleSheetWebhook('deleteLAB', { id });

  res.json({ ok: true });
});

app.delete('/api/rab/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const db = readDb();
  db.rabList = db.rabList.filter((r) => r.id !== id);
  db.sheetConfig.lastSyncedAt = new Date().toISOString();
  writeDb(db);

  syncToGoogleSheetWebhook('deleteRAB', { id });

  res.json({ ok: true });
});

app.post('/api/sheet-config', (req: Request, res: Response) => {
  const config = req.body;
  const db = readDb();
  db.sheetConfig = {
    ...db.sheetConfig,
    ...config,
    lastSyncedAt: new Date().toISOString(),
  };
  writeDb(db);
  res.json({ ok: true, sheetConfig: db.sheetConfig });
});

app.post('/api/reset-data', (req: Request, res: Response) => {
  const db = readDb();
  db.labList = [];
  db.transaksiList = [];
  db.rabList = [];
  db.sheetConfig.lastSyncedAt = new Date().toISOString();
  writeDb(db);
  console.log('[FIA Server] Seluruh data demo telah dikosongkan.');
  res.json({ ok: true, message: 'Seluruh data berhasil dikosongkan.' });
});

async function startServer() {
  if (process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'))) {
    app.use(express.static(path.resolve(process.cwd(), 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(process.cwd(), 'dist/index.html'));
    });
  } else {
    // In dev mode, mount Vite middlewares
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[FIA Server] Always-on shared server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
