import type { DashboardPayload, VaultFile, VaultFolder } from '../types/vault';

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function checkVaultId(userId: string): Promise<{ exists: boolean; userId: string }> {
  const res = await fetch('/api/vaults/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  });
  return parseJsonResponse(res);
}

export async function createVault(
  userId: string,
  passcode: string,
  displayName = ''
): Promise<{ token: string; userId: string; displayName: string; recoveryCode: string }> {
  const res = await fetch('/api/vaults/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, passcode, displayName }),
  });
  return parseJsonResponse(res);
}

export async function unlockVault(
  userId: string,
  passcode: string
): Promise<{ token: string; userId: string; displayName: string }> {
  const res = await fetch('/api/vaults/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, passcode }),
  });
  return parseJsonResponse(res);
}

export async function unlockVaultByCredential(
  identifier: string,
  passcode: string
): Promise<{ token: string; userId: string; displayName: string }> {
  const res = await fetch('/api/vaults/unlock-by-name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, passcode }),
  });
  return parseJsonResponse(res);
}

export async function recoverVault(
  userId: string,
  recoveryCode: string,
  newPasscode: string
): Promise<{ token: string; userId: string; displayName: string; recoveryCode: string }> {
  const res = await fetch('/api/vaults/recover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, recoveryCode, newPasscode }),
  });
  return parseJsonResponse(res);
}

export async function updateVaultProfile(
  token: string,
  displayName: string
): Promise<{ userId: string; displayName: string }> {
  const res = await fetch('/api/vaults/profile', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ displayName }),
  });
  return parseJsonResponse(res);
}

export async function changeVaultPasscode(
  token: string,
  currentPasscode: string,
  newPasscode: string
): Promise<{ success: boolean }> {
  const res = await fetch('/api/vaults/change-passcode', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPasscode, newPasscode }),
  });
  return parseJsonResponse(res);
}

export async function fetchDashboard(token: string): Promise<DashboardPayload> {
  const res = await fetch('/api/vaults/dashboard', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonResponse(res);
}

export async function createFolder(token: string, name: string): Promise<VaultFolder> {
  const res = await fetch('/api/folders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name }),
  });
  return parseJsonResponse(res);
}

export async function renameFolder(token: string, folderId: string, name: string): Promise<{ id: string; name: string }> {
  const res = await fetch(`/api/folders/${encodeURIComponent(folderId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name }),
  });
  return parseJsonResponse(res);
}

export async function deleteFolder(
  token: string,
  folderId: string,
  mode: 'move_to_root' | 'delete_files'
): Promise<{ success: boolean }> {
  const res = await fetch(`/api/folders/${encodeURIComponent(folderId)}?mode=${mode}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonResponse(res);
}

export function uploadFilesWithProgress(
  token: string,
  files: File[],
  folderId: string | null,
  onProgress: (percent: number) => void,
  hidden = false
): Promise<{ files: VaultFile[] }> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    if (folderId) {
      formData.append('folderId', folderId);
    }
    if (hidden) {
      formData.append('hidden', '1');
    }
    for (const file of files) {
      formData.append('files', file);
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/files/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed as { files: VaultFile[] });
        } else {
          reject(new Error(parsed?.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading files.'));
    xhr.send(formData);
  });
}

export async function updateFile(
  token: string,
  fileId: string,
  updates: { name?: string; folderId?: string | null; isHidden?: boolean }
): Promise<VaultFile> {
  const res = await fetch(`/api/files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(updates),
  });
  return parseJsonResponse(res);
}

export async function fetchHiddenFiles(
  token: string,
  passcode: string
): Promise<{ files: VaultFile[] }> {
  const res = await fetch('/api/vaults/hidden-files', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ passcode }),
  });
  return parseJsonResponse(res);
}

export async function deleteFile(token: string, fileId: string): Promise<{ success: boolean }> {
  const res = await fetch(`/api/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonResponse(res);
}

export async function fetchPrivateFileBlob(
  token: string,
  fileId: string,
  download = false
): Promise<{ blob: Blob; contentType: string }> {
  const query = download ? '?download=1' : '';
  const res = await fetch(`/api/files/${encodeURIComponent(fileId)}/content${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to retrieve file.');
  }
  const blob = await res.blob();
  return {
    blob,
    contentType: res.headers.get('Content-Type') || blob.type || 'application/octet-stream',
  };
}

export async function exportVaultZip(token: string): Promise<{ blob: Blob; fileName: string }> {
  const res = await fetch('/api/vaults/export-zip', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to export vault files.');
  }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const fileName = match?.[1] || 'MY_VAULT_backup.zip';
  return { blob, fileName };
}

export async function importVaultZip(
  token: string,
  archiveFile: File
): Promise<{ importedCount: number }> {
  const formData = new FormData();
  formData.append('archive', archiveFile);
  const res = await fetch('/api/vaults/import-zip', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  return parseJsonResponse(res);
}

interface SaveFilePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
  }) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

export async function saveBlobAsFile(blob: Blob, suggestedName: string): Promise<void> {
  const pickerWindow = window as SaveFilePickerWindow;
  if (typeof pickerWindow.showSaveFilePicker === 'function') {
    try {
      const handle = await pickerWindow.showSaveFilePicker({ suggestedName });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return;
    } catch (err) {
      // If user explicitly cancelled the native Save As dialog, stop cleanly
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      // SecurityError in cross-origin iframes or unsupported environments falls back to standard download
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = suggestedName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value >= 100 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function formatUploadDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatCategoryLabel(category: string): string {
  switch (category) {
    case 'image':
      return 'Image';
    case 'audio':
      return 'Audio';
    case 'video':
      return 'Video';
    case 'pdf':
      return 'PDF';
    case 'document':
      return 'Document';
    case 'archive':
      return 'Archive';
    default:
      return 'File';
  }
}
