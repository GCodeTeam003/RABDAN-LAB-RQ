import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  deleteDoc,
  onSnapshot,
  query,
  limit,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  isFirestoreOfflineOrUnavailableError,
} from '../lib/firebase';
import { LABRecord, RABRecord, TransaksiRecord } from '../types';
import { computeLABRecord } from '../utils/formatters';

export const LAB_COLLECTION = 'lab';
export const TRANSAKSI_COLLECTION = 'transaksi';
export const RAB_COLLECTION = 'rab';
export const SETTINGS_COLLECTION = 'settings';
export const SHEET_CONFIG_DOC_ID = 'sheet_config';

const COLLECTION_QUERY_LIMIT = 2000;

export interface SheetConfigData {
  spreadsheetName?: string;
  spreadsheetId?: string;
  webAppUrl?: string;
  adminPin?: string;
  updatedAt?: string;
}

/**
 * Save Google Sheet configuration permanently to Cloud Firestore
 */
export async function saveFirestoreSheetConfig(config: SheetConfigData): Promise<void> {
  const docRef = doc(db, SETTINGS_COLLECTION, SHEET_CONFIG_DOC_ID);
  try {
    const payload: Record<string, any> = {
      spreadsheetName: config.spreadsheetName || 'Database Keuangan RQ Ulul Azmi (RAB & LAB)',
      spreadsheetId: config.spreadsheetId || '',
      webAppUrl: config.webAppUrl || '',
      updatedAt: new Date().toISOString(),
    };
    if (config.adminPin) {
      payload.adminPin = config.adminPin;
    }
    await setDoc(docRef, payload, { merge: true });
  } catch (err) {
    if (isFirestoreOfflineOrUnavailableError(err)) throw err;
    handleFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${SHEET_CONFIG_DOC_ID}`);
  }
}

/**
 * Get Google Sheet configuration from Cloud Firestore
 */
export async function getFirestoreSheetConfig(): Promise<SheetConfigData | null> {
  const docRef = doc(db, SETTINGS_COLLECTION, SHEET_CONFIG_DOC_ID);
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data() as SheetConfigData;
    }
    return null;
  } catch (err) {
    if (isFirestoreOfflineOrUnavailableError(err)) {
      try {
        const cached = await getDocFromCache(docRef);
        return cached.exists() ? (cached.data() as SheetConfigData) : null;
      } catch {
        return null;
      }
    }
    handleFirestoreError(err, OperationType.GET, `${SETTINGS_COLLECTION}/${SHEET_CONFIG_DOC_ID}`);
    return null;
  }
}

async function getFirestoreCachedAllData(): Promise<{
  labList: LABRecord[];
  rabList: RABRecord[];
  transaksiList: TransaksiRecord[];
  sheetConfig?: SheetConfigData;
} | null> {
  const [labSnap, rabSnap, trxSnap, configSnap] = await Promise.all([
    getDocsFromCache(query(collection(db, LAB_COLLECTION), limit(COLLECTION_QUERY_LIMIT))).catch(() => null),
    getDocsFromCache(query(collection(db, RAB_COLLECTION), limit(COLLECTION_QUERY_LIMIT))).catch(() => null),
    getDocsFromCache(query(collection(db, TRANSAKSI_COLLECTION), limit(COLLECTION_QUERY_LIMIT))).catch(() => null),
    getDocFromCache(doc(db, SETTINGS_COLLECTION, SHEET_CONFIG_DOC_ID)).catch(() => null),
  ]);

  const hasAnyCache = Boolean(
    (labSnap && labSnap.docs.length > 0) ||
      (rabSnap && rabSnap.docs.length > 0) ||
      (trxSnap && trxSnap.docs.length > 0) ||
      (configSnap && configSnap.exists())
  );

  if (!hasAnyCache) {
    return null;
  }

  const rawLabList = labSnap ? labSnap.docs.map((d) => ({ id: d.id, ...d.data() } as LABRecord)) : [];
  const rabList = rabSnap ? rabSnap.docs.map((d) => ({ id: d.id, ...d.data() } as RABRecord)) : [];
  const transaksiList = trxSnap
    ? trxSnap.docs.map((d) => ({ id: d.id, ...d.data() } as TransaksiRecord))
    : [];
  const labList = rawLabList.map((l) => computeLABRecord(l, transaksiList));
  const sheetConfig =
    configSnap && configSnap.exists() ? (configSnap.data() as SheetConfigData) : undefined;

  return { labList, rabList, transaksiList, sheetConfig };
}

/**
 * Fetch all documents and persistent settings from Firestore collections
 */
export async function getFirestoreAllData(): Promise<{
  labList: LABRecord[];
  rabList: RABRecord[];
  transaksiList: TransaksiRecord[];
  sheetConfig?: SheetConfigData;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const cached = await getFirestoreCachedAllData();
    if (cached) return cached;
    throw new Error('FIRESTORE_OFFLINE_UNAVAILABLE');
  }

  const labQuery = query(collection(db, LAB_COLLECTION), limit(COLLECTION_QUERY_LIMIT));
  const rabQuery = query(collection(db, RAB_COLLECTION), limit(COLLECTION_QUERY_LIMIT));
  const trxQuery = query(collection(db, TRANSAKSI_COLLECTION), limit(COLLECTION_QUERY_LIMIT));
  const configRef = doc(db, SETTINGS_COLLECTION, SHEET_CONFIG_DOC_ID);

  try {
    const [labSnap, rabSnap, trxSnap, configSnap] = await Promise.all([
      getDocs(labQuery),
      getDocs(rabQuery),
      getDocs(trxQuery),
      getDoc(configRef).catch((configErr) => {
        if (isFirestoreOfflineOrUnavailableError(configErr)) {
          return getDocFromCache(configRef).catch(() => null);
        }
        throw configErr;
      }),
    ]);

    const rawLabList = labSnap.docs.map((d) => ({ id: d.id, ...d.data() } as LABRecord));
    const rabList = rabSnap.docs.map((d) => ({ id: d.id, ...d.data() } as RABRecord));
    const transaksiList = trxSnap.docs.map(
      (d) => ({ id: d.id, ...d.data() } as TransaksiRecord)
    );
    const labList = rawLabList.map((l) => computeLABRecord(l, transaksiList));
    const sheetConfig =
      configSnap && configSnap.exists() ? (configSnap.data() as SheetConfigData) : undefined;

    return { labList, rabList, transaksiList, sheetConfig };
  } catch (err) {
    if (isFirestoreOfflineOrUnavailableError(err)) {
      const cached = await getFirestoreCachedAllData();
      if (cached) {
        return cached;
      }
      throw new Error('FIRESTORE_OFFLINE_UNAVAILABLE');
    }
    handleFirestoreError(err, OperationType.GET, 'all_collections');
    return { labList: [], rabList: [], transaksiList: [] };
  }
}

/**
 * Real-time listener for multi-user automatic synchronization across all devices
 */
export function subscribeToFirestoreData(
  onUpdate: (data: {
    labList: LABRecord[];
    rabList: RABRecord[];
    transaksiList: TransaksiRecord[];
    sheetConfig?: SheetConfigData;
  }) => void
) {
  let currentLab: LABRecord[] = [];
  let currentRab: RABRecord[] = [];
  let currentTrx: TransaksiRecord[] = [];
  let currentConfig: SheetConfigData | undefined = undefined;
  let hasLab = false;
  let hasRab = false;
  let hasTrx = false;

  const triggerUpdate = () => {
    if (!hasLab || !hasRab || !hasTrx) return;
    const computedLabs = currentLab.map((l) => computeLABRecord(l, currentTrx));
    onUpdate({
      labList: computedLabs,
      rabList: currentRab,
      transaksiList: currentTrx,
      sheetConfig: currentConfig,
    });
  };

  const handleListenerError = (error: unknown, path: string) => {
    if (isFirestoreOfflineOrUnavailableError(error)) {
      console.warn(`Firestore listener (${path}) sedang offline/menunggu koneksi.`);
      return;
    }
    handleFirestoreError(error, OperationType.GET, path);
  };

  const unsubLab = onSnapshot(
    query(collection(db, LAB_COLLECTION), limit(COLLECTION_QUERY_LIMIT)),
    (snap) => {
      currentLab = snap.docs.map((d) => ({ id: d.id, ...d.data() } as LABRecord));
      hasLab = true;
      triggerUpdate();
    },
    (error) => handleListenerError(error, LAB_COLLECTION)
  );

  const unsubRab = onSnapshot(
    query(collection(db, RAB_COLLECTION), limit(COLLECTION_QUERY_LIMIT)),
    (snap) => {
      currentRab = snap.docs.map((d) => ({ id: d.id, ...d.data() } as RABRecord));
      hasRab = true;
      triggerUpdate();
    },
    (error) => handleListenerError(error, RAB_COLLECTION)
  );

  const unsubTrx = onSnapshot(
    query(collection(db, TRANSAKSI_COLLECTION), limit(COLLECTION_QUERY_LIMIT)),
    (snap) => {
      currentTrx = snap.docs.map((d) => ({ id: d.id, ...d.data() } as TransaksiRecord));
      hasTrx = true;
      triggerUpdate();
    },
    (error) => handleListenerError(error, TRANSAKSI_COLLECTION)
  );

  const unsubConfig = onSnapshot(
    doc(db, SETTINGS_COLLECTION, SHEET_CONFIG_DOC_ID),
    (snap) => {
      if (snap.exists()) {
        currentConfig = snap.data() as SheetConfigData;
        triggerUpdate();
      }
    },
    (error) => handleListenerError(error, `${SETTINGS_COLLECTION}/${SHEET_CONFIG_DOC_ID}`)
  );

  return () => {
    unsubLab();
    unsubRab();
    unsubTrx();
    unsubConfig();
  };
}

/**
 * Save / Update LAB document in Cloud Firestore
 */
export async function saveFirestoreLAB(lab: LABRecord): Promise<void> {
  const docRef = doc(db, LAB_COLLECTION, lab.id);
  try {
    const cleanGroups = Array.isArray(lab.rekapMergeGroups)
      ? lab.rekapMergeGroups
          .filter((g) => g && g.id && Array.isArray(g.transaksiIds) && g.transaksiIds.length > 0)
          .map((g) => ({
            id: String(g.id).slice(0, 100),
            keterangan: String(g.keterangan || '').slice(0, 500),
            ...(g.tanggal ? { tanggal: String(g.tanggal).slice(0, 50) } : {}),
            transaksiIds: g.transaksiIds.map((tid) => String(tid).slice(0, 100)),
          }))
      : [];

    await setDoc(docRef, {
      nomor: lab.nomor || '',
      bulan: lab.bulan || '',
      tahun: Number(lab.tahun) || new Date().getFullYear(),
      tanggal: lab.tanggal || '',
      kota: lab.kota || 'Kibang Budi Jaya',
      ketuaRQ: lab.ketuaRQ || 'AL MUTAQIN',
      bendaharaRQ: lab.bendaharaRQ || 'HAMIDAH FAUZIYAH',
      saldoAwal: Number(lab.saldoAwal) || 0,
      totalMasuk: Number(lab.totalMasuk) || 0,
      totalKeluar: Number(lab.totalKeluar) || 0,
      saldoAkhir: Number(lab.saldoAkhir) || 0,
      trxCount: Number(lab.trxCount) || 0,
      hasLink: !!lab.hasLink,
      createdAt: lab.createdAt || new Date().toISOString(),
      mergeBuktiTransaksi: lab.mergeBuktiTransaksi !== false,
      rekapMergeGroups: cleanGroups,
    });
  } catch (err) {
    if (isFirestoreOfflineOrUnavailableError(err)) throw err;
    handleFirestoreError(err, OperationType.WRITE, `${LAB_COLLECTION}/${lab.id}`);
  }
}

/**
 * Save / Update Transaksi document in Cloud Firestore
 */
export async function saveFirestoreTransaksi(trx: TransaksiRecord): Promise<void> {
  const docRef = doc(db, TRANSAKSI_COLLECTION, trx.id);
  try {
    await setDoc(docRef, {
      idLAB: trx.idLAB || '',
      tanggal: trx.tanggal || '',
      keterangan: trx.keterangan || '',
      masuk: Number(trx.masuk) || 0,
      keluar: Number(trx.keluar) || 0,
      tag: String(trx.tag || '').trim().slice(0, 150),
      createdAt: trx.createdAt || new Date().toISOString(),
    });
  } catch (err) {
    if (isFirestoreOfflineOrUnavailableError(err)) throw err;
    handleFirestoreError(err, OperationType.WRITE, `${TRANSAKSI_COLLECTION}/${trx.id}`);
  }
}

/**
 * Save / Update RAB document in Cloud Firestore
 */
export async function saveFirestoreRAB(rab: RABRecord): Promise<void> {
  const docRef = doc(db, RAB_COLLECTION, rab.id);
  try {
    const cleanItems = Array.isArray(rab.items)
      ? rab.items
          .filter((item) => item && String(item.rincian ?? '').trim().length > 0)
          .map((item, idx) => ({
            id: String(item.id || `item-${idx + 1}`).slice(0, 100),
            rincian: String(item.rincian || '').trim().slice(0, 300),
            jumlah: Math.max(0, Math.round(Number(item.jumlah) || 0)),
          }))
      : [];
    const computedTotal =
      cleanItems.length > 0
        ? cleanItems.reduce((acc, item) => acc + item.jumlah, 0)
        : Math.max(0, Math.round(Number(rab.total) || 0));

    await setDoc(docRef, {
      nomor: String(rab.nomor || '').slice(0, 100),
      bulan: String(rab.bulan || '').slice(0, 50),
      tahun: Number(rab.tahun) || new Date().getFullYear(),
      tanggal: String(rab.tanggal || '').slice(0, 50),
      kota: String(rab.kota || 'Kibang Budi Jaya').slice(0, 100),
      ketuaRQ: String(rab.ketuaRQ || 'AL MUTAQIN').slice(0, 100),
      bendaharaRQ: String(rab.bendaharaRQ || 'HAMIDAH FAUZIYAH').slice(0, 100),
      ketuaYayasan: String(rab.ketuaYayasan || 'SURYADI').slice(0, 100),
      total: computedTotal,
      itemCount: cleanItems.length > 0 ? cleanItems.length : Number(rab.itemCount) || 0,
      items: cleanItems,
      hasLink: !!rab.hasLink,
      createdAt: String(rab.createdAt || new Date().toISOString()).slice(0, 100),
    });
  } catch (err) {
    if (isFirestoreOfflineOrUnavailableError(err)) throw err;
    handleFirestoreError(err, OperationType.WRITE, `${RAB_COLLECTION}/${rab.id}`);
  }
}

/**
 * Delete Transaksi
 */
export async function deleteFirestoreTransaksi(id: string): Promise<void> {
  const docRef = doc(db, TRANSAKSI_COLLECTION, id);
  try {
    await deleteDoc(docRef);
  } catch (err) {
    if (isFirestoreOfflineOrUnavailableError(err)) throw err;
    handleFirestoreError(err, OperationType.DELETE, `${TRANSAKSI_COLLECTION}/${id}`);
  }
}

/**
 * Delete LAB
 */
export async function deleteFirestoreLAB(id: string): Promise<void> {
  const docRef = doc(db, LAB_COLLECTION, id);
  try {
    await deleteDoc(docRef);
  } catch (err) {
    if (isFirestoreOfflineOrUnavailableError(err)) throw err;
    handleFirestoreError(err, OperationType.DELETE, `${LAB_COLLECTION}/${id}`);
  }
}

/**
 * Delete RAB
 */
export async function deleteFirestoreRAB(id: string): Promise<void> {
  const docRef = doc(db, RAB_COLLECTION, id);
  try {
    await deleteDoc(docRef);
  } catch (err) {
    if (isFirestoreOfflineOrUnavailableError(err)) throw err;
    handleFirestoreError(err, OperationType.DELETE, `${RAB_COLLECTION}/${id}`);
  }
}

/**
 * Clear all records from Firestore collections (used for resetting database to clean state)
 */
export async function clearFirestoreAllData(): Promise<void> {
  try {
    const [labSnap, rabSnap, trxSnap] = await Promise.all([
      getDocs(collection(db, LAB_COLLECTION)),
      getDocs(collection(db, RAB_COLLECTION)),
      getDocs(collection(db, TRANSAKSI_COLLECTION)),
    ]);

    const deletes: Promise<void>[] = [];
    labSnap.docs.forEach((d) => deletes.push(deleteDoc(d.ref)));
    rabSnap.docs.forEach((d) => deletes.push(deleteDoc(d.ref)));
    trxSnap.docs.forEach((d) => deletes.push(deleteDoc(d.ref)));

    await Promise.all(deletes);
  } catch (err) {
    console.warn('Failed clearing Firestore:', err);
  }
}
