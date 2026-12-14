export type FileCategory =
  | 'image'
  | 'audio'
  | 'video'
  | 'pdf'
  | 'document'
  | 'archive'
  | 'other';

export interface VaultFolder {
  id: string;
  name: string;
  fileCount: number;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface VaultFile {
  id: string;
  folderId: string | null;
  name: string;
  mimeType: string;
  category: FileCategory;
  sizeBytes: number;
  previewable: boolean;
  isHidden?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VaultStats {
  totalStorageBytes: number;
  totalFiles: number;
  totalImages: number;
  totalAudio: number;
  totalVideos: number;
  totalDocuments: number;
  totalFolders: number;
  hiddenFiles?: number;
}

export interface DashboardPayload {
  userId: string;
  displayName: string;
  quotaBytes: number;
  stats: VaultStats;
  folders: VaultFolder[];
  files: VaultFile[];
  recentFiles: VaultFile[];
}

export interface VaultSession {
  userId: string;
  displayName?: string;
  token: string;
}
