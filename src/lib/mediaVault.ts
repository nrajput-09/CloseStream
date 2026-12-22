import type { SharedFileKind } from '../types';
import { api } from './api';

const DB_NAME = 'closestream_media_vault_v1';
const STORE_NAME = 'files';
const DB_VERSION = 1;

export const MAX_VAULT_FILE_BYTES = 50 * 1024 * 1024; // Matches the backend default.

const DANGEROUS_EXTENSIONS = [
  '.exe',
  '.bat',
  '.cmd',
  '.msi',
  '.sh',
  '.scr',
  '.com',
  '.vbs',
  '.html',
  '.htm',
  '.svg',
  '.js',
  '.mjs',
  '.php',
  '.ps1',
  '.dll',
];

export function isAllowedUploadFile(file: File): { ok: boolean; reason?: string } {
  const lower = file.name.toLowerCase();
  if (DANGEROUS_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return { ok: false, reason: 'Executable or active script files cannot be uploaded for safety.' };
  }
  if (file.size > MAX_VAULT_FILE_BYTES) {
    return { ok: false, reason: `${file.name} exceeds the 50 MB upload limit.` };
  }
  return { ok: true };
}

export function classifyFileKind(mimeType: string, fileName: string): SharedFileKind {
  const lower = fileName.toLowerCase();
  if (
    mimeType.startsWith('video/') ||
    /\.(mp4|webm|mov|mkv|m4v|ogv)$/i.test(lower)
  ) {
    return 'video';
  }
  if (
    mimeType.startsWith('audio/') ||
    /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(lower)
  ) {
    return 'audio';
  }
  if (
    mimeType.startsWith('image/') ||
    /\.(png|jpe?g|gif|webp|avif)$/i.test(lower)
  ) {
    return 'image';
  }
  return 'document';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open media vault'));
  });
}

export async function saveBlobToVault(id: string, blob: Blob): Promise<void> {
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save file'));
  });
}

export async function getBlobFromVault(id: string): Promise<Blob | null> {
  try {
    const db = await openVaultDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as Blob | undefined) || null);
      req.onerror = () => reject(req.error || new Error('Failed to read file'));
    });
    if (blob) return blob;
  } catch {
    // IndexedDB is optional. The remote vault is available across browsers.
  }
  return api.downloadSharedFile(id);
}

export async function deleteBlobFromVault(id: string): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete file'));
    });
  } catch {
    // ignore cleanup failure
  }
}

export async function getVaultObjectUrl(id: string): Promise<string | null> {
  const blob = await getBlobFromVault(id);
  if (!blob) return null;
  return URL.createObjectURL(blob);
}

/** Converts .srt subtitle text to browser-native WebVTT blob URL */
export async function subtitleFileToVttUrl(file: File): Promise<string> {
  const raw = await file.text();
  let vtt = raw.trim();
  if (!vtt.startsWith('WEBVTT')) {
    vtt =
      'WEBVTT\n\n' +
      raw
        .replace(/\r\n/g, '\n')
        .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  }
  const blob = new Blob([vtt], { type: 'text/vtt' });
  return URL.createObjectURL(blob);
}
