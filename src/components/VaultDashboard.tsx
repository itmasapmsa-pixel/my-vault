import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Archive,
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  File as FileIcon,
  FileArchive,
  FileText,
  Film,
  Folder,
  FolderInput,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Lock,
  Menu,
  Music,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  Trash2,
  UploadCloud,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  changeVaultPasscode,
  createFolder,
  deleteFile,
  deleteFolder,
  exportVaultZip,
  fetchDashboard,
  fetchPrivateFileBlob,
  formatBytes,
  formatCategoryLabel,
  formatUploadDate,
  importVaultZip,
  renameFolder,
  saveBlobAsFile,
  updateFile,
  updateVaultProfile,
  uploadFilesWithProgress,
} from '../lib/vaultApi';
import type { DashboardPayload, FileCategory, VaultFile, VaultFolder, VaultSession } from '../types/vault';
import { FilePreviewModal } from './FilePreviewModal';
import {
  DeleteFolderModal,
  MoveFileModal,
  SecurityModal,
  SwitchVaultModal,
  TextPromptModal,
  UnlockHiddenModal,
} from './VaultModals';

interface VaultDashboardProps {
  session: VaultSession;
  onSwitchVault: (nextSession: VaultSession) => void;
  onLockVault: () => void;
}

type CategoryFilter = 'all' | FileCategory;

function getFileIcon(category: FileCategory) {
  switch (category) {
    case 'image':
      return ImageIcon;
    case 'audio':
      return Music;
    case 'video':
      return Film;
    case 'pdf':
    case 'document':
      return FileText;
    case 'archive':
      return Archive;
    default:
      return FileIcon;
  }
}

export function VaultDashboard({ session, onSwitchVault, onLockVault }: VaultDashboardProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [uploadSuccessMessage, setUploadSuccessMessage] = useState<string | null>(null);

  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Upload & archive state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hiddenFileInputRef = useRef<HTMLInputElement | null>(null);
  const archiveInputRef = useRef<HTMLInputElement | null>(null);
  const filesSectionRef = useRef<HTMLElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [exportingZip, setExportingZip] = useState(false);
  const [importingZip, setImportingZip] = useState(false);
  const [deviceStatusMessage, setDeviceStatusMessage] = useState<string | null>(null);
  const [userNameDraft, setUserNameDraft] = useState(session.displayName || '');
  const [savingUserName, setSavingUserName] = useState(false);
  const [copiedDeviceLink, setCopiedDeviceLink] = useState(false);

  // Hidden files view (only populated after password verification)
  const [hiddenViewActive, setHiddenViewActive] = useState(false);
  const [hiddenFiles, setHiddenFiles] = useState<VaultFile[] | null>(null);
  const [unlockHiddenOpen, setUnlockHiddenOpen] = useState(false);

  // Modals
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [renamingFolder, setRenamingFolder] = useState<VaultFolder | null>(null);
  const [deletingFolder, setDeletingFolder] = useState<VaultFolder | null>(null);
  const [renamingFile, setRenamingFile] = useState<VaultFile | null>(null);
  const [movingFile, setMovingFile] = useState<VaultFile | null>(null);
  const [previewFile, setPreviewFile] = useState<VaultFile | null>(null);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [switchVaultOpen, setSwitchVaultOpen] = useState(false);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setSyncing(true);
      try {
        const payload = await fetchDashboard(session.token);
        setData(payload);
        setUserNameDraft(payload.displayName || '');
        setBannerError(null);
        // Clear active folder if it was deleted on another device
        setActiveFolderId((prev) =>
          prev && !payload.folders.some((f) => f.id === prev) ? null : prev
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to synchronize vault.';
        if (message.toLowerCase().includes('session') || message.toLowerCase().includes('authentication')) {
          onLockVault();
          return;
        }
        setBannerError(message);
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [session.token, onLockVault]
  );

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  const activeFolder = useMemo(
    () => data?.folders.find((f) => f.id === activeFolderId) ?? null,
    [data, activeFolderId]
  );

  const filteredFiles = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.files.filter((file) => {
      if (activeFolderId !== null && file.folderId !== activeFolderId) return false;
      if (categoryFilter !== 'all' && file.category !== categoryFilter) return false;
      if (q && !file.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, activeFolderId, categoryFilter, searchQuery]);

  const folderNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of data?.folders ?? []) {
      map.set(f.id, f.name);
    }
    return map;
  }, [data]);

  const activeFiles = useMemo(() => {
    if (hiddenViewActive) {
      const q = searchQuery.trim().toLowerCase();
      return (hiddenFiles ?? []).filter((file) => {
        if (categoryFilter !== 'all' && file.category !== categoryFilter) return false;
        if (q && !file.name.toLowerCase().includes(q)) return false;
        return true;
      });
    }
    return filteredFiles;
  }, [hiddenViewActive, hiddenFiles, filteredFiles, categoryFilter, searchQuery]);

  const handleOpenHiddenSection = () => {
    setMobileMenuOpen(false);
    if (hiddenFiles !== null) {
      setActiveFolderId(null);
      setHiddenViewActive(true);
    } else {
      setUnlockHiddenOpen(true);
    }
  };

  const handleLockHiddenSection = () => {
    setHiddenViewActive(false);
    setHiddenFiles(null);
  };

  const handleToggleFileHidden = async (file: VaultFile, hide: boolean) => {
    setBannerError(null);
    setUploadSuccessMessage(null);
    try {
      const updated = await updateFile(session.token, file.id, { isHidden: hide });
      if (hide) {
        setHiddenFiles((prev) => (prev ? [updated, ...prev.filter((f) => f.id !== updated.id)] : prev));
        setUploadSuccessMessage(`"${file.name}" is now hidden and will not show in Files.`);
      } else {
        setHiddenFiles((prev) => (prev ? prev.filter((f) => f.id !== file.id) : null));
        setUploadSuccessMessage(`"${file.name}" was restored to Files.`);
      }
      await loadDashboard(true);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update file visibility.');
    }
  };

  const handleUploadFiles = async (fileList: FileList | File[], asHidden = false) => {
    const selected = Array.from(fileList);
    if (selected.length === 0) return;

    setUploadingCount(selected.length);
    setUploadProgress(0);
    setBannerError(null);
    setUploadSuccessMessage(null);

    try {
      const targetFolderId = asHidden ? null : activeFolderId;
      const uploaded = await uploadFilesWithProgress(
        session.token,
        selected,
        targetFolderId,
        (pct) => {
          setUploadProgress(pct);
        },
        asHidden
      );

      if (asHidden) {
        if (uploaded.files?.length) {
          setHiddenFiles((prev) => {
            if (!prev) return prev;
            const existingIds = new Set(prev.map((f) => f.id));
            const fresh = uploaded.files.filter((f) => !existingIds.has(f.id));
            return [...fresh, ...prev];
          });
          setData((prev) => {
            if (!prev) return prev;
            const addedBytes = uploaded.files.reduce((sum, f) => sum + f.sizeBytes, 0);
            return {
              ...prev,
              stats: {
                ...prev.stats,
                totalStorageBytes: prev.stats.totalStorageBytes + addedBytes,
                hiddenFiles: (prev.stats.hiddenFiles ?? 0) + uploaded.files.length,
              },
            };
          });
          const label =
            uploaded.files.length === 1
              ? `Hidden "${uploaded.files[0].name}" in Hidden Files (not shown in Files).`
              : `Hidden ${uploaded.files.length} files in Hidden Files (not shown in Files).`;
          setUploadSuccessMessage(label);
        }
      } else {
        // Ensure uploaded files are immediately visible in Files regardless of previous filter/search/hidden tab
        setHiddenViewActive(false);
        setCategoryFilter('all');
        setSearchQuery('');
        if (uploaded.files?.length) {
          setData((prev) => {
            if (!prev) return prev;
            const existingIds = new Set(prev.files.map((f) => f.id));
            const fresh = uploaded.files.filter((f) => !existingIds.has(f.id));
            const nextFiles = [...fresh, ...prev.files];
            const addedBytes = fresh.reduce((sum, f) => sum + f.sizeBytes, 0);
            return {
              ...prev,
              files: nextFiles,
              recentFiles: nextFiles.slice(0, 6),
              stats: {
                ...prev.stats,
                totalFiles: prev.stats.totalFiles + fresh.length,
                totalStorageBytes: prev.stats.totalStorageBytes + addedBytes,
              },
            };
          });
          const label =
            uploaded.files.length === 1
              ? `Added "${uploaded.files[0].name}" to Files.`
              : `Added ${uploaded.files.length} files to Files.`;
          setUploadSuccessMessage(label);
          setTimeout(() => {
            filesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 120);
        }
      }
      await loadDashboard(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.';
      if (message.toLowerCase().includes('session') || message.toLowerCase().includes('authentication')) {
        onLockVault();
        return;
      }
      setBannerError(message);
    } finally {
      setUploadingCount(0);
      setUploadProgress(0);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (hiddenFileInputRef.current) {
        hiddenFileInputRef.current.value = '';
      }
    }
  };

  const handleDownloadFile = async (file: VaultFile) => {
    try {
      const { blob } = await fetchPrivateFileBlob(session.token, file.id, true);
      await saveBlobAsFile(blob, file.name);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleSaveAllAsFiles = async () => {
    setExportingZip(true);
    setDeviceStatusMessage(null);
    setBannerError(null);
    try {
      const { blob, fileName } = await exportVaultZip(session.token);
      await saveBlobAsFile(blob, fileName);
      setDeviceStatusMessage(`Saved vault files to your device as ${fileName}.`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to save vault files.');
    } finally {
      setExportingZip(false);
    }
  };

  const handleImportSavedZip = async (archiveFile: File) => {
    setImportingZip(true);
    setDeviceStatusMessage(null);
    setBannerError(null);
    try {
      const result = await importVaultZip(session.token, archiveFile);
      await loadDashboard(true);
      setDeviceStatusMessage(
        `Opened ${result.importedCount} ${result.importedCount === 1 ? 'file' : 'files'} from your saved device archive.`
      );
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to open saved archive.');
    } finally {
      setImportingZip(false);
      if (archiveInputRef.current) {
        archiveInputRef.current.value = '';
      }
    }
  };

  const handleSaveUserName = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUserName(true);
    setDeviceStatusMessage(null);
    setBannerError(null);
    try {
      const updated = await updateVaultProfile(session.token, userNameDraft);
      setUserNameDraft(updated.displayName);
      await loadDashboard(true);
      setDeviceStatusMessage(
        updated.displayName
          ? `Saved user name "${updated.displayName}" for Vault #${session.userId}.`
          : `Cleared user name for Vault #${session.userId}.`
      );
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to save user name.');
    } finally {
      setSavingUserName(false);
    }
  };

  const handleCopyDeviceAccess = async () => {
    const labelName = data?.displayName ? ` (${data.displayName})` : '';
    const shareText = `Open MY VAULT on another device:\n${window.location.origin}\nPress ADD / ENTER and enter USER ID: ${session.userId}${labelName}`;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedDeviceLink(true);
      setTimeout(() => setCopiedDeviceLink(false), 2200);
    } catch {
      setDeviceStatusMessage(`On another device, open ${window.location.origin} and enter USER ID ${session.userId}.`);
    }
  };

  const handleDeleteFile = async (file: VaultFile) => {
    try {
      await deleteFile(session.token, file.id);
      if (previewFile?.id === file.id) {
        setPreviewFile(null);
      }
      setHiddenFiles((prev) => (prev ? prev.filter((f) => f.id !== file.id) : null));
      await loadDashboard(true);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to delete file.');
    }
  };

  const quotaPct = data
    ? Math.min(100, Math.round((data.stats.totalStorageBytes / data.quotaBytes) * 100))
    : 0;

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 py-5 border-b border-slate-800/80 flex items-center justify-between">
        <div className="min-w-0">
          <span className="font-display text-lg font-bold tracking-tight text-white">MY VAULT</span>
          <p className="text-xs font-mono text-blue-400 mt-0.5 tabular-nums truncate">
            USER ID · {session.userId}
            {data?.displayName ? ` · ${data.displayName}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary + ADD FILE action */}
      <div className="p-4">
        <button
          type="button"
          onClick={() => {
            fileInputRef.current?.click();
            setMobileMenuOpen(false);
          }}
          className="w-full py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-sm font-bold text-white shadow-lg shadow-blue-600/25 inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-5 h-5" />
          <span>ADD FILE</span>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 space-y-6 pb-4">
        <div className="space-y-1">
          <p className="px-3 text-xs font-medium text-slate-400 mb-2">Storage</p>
          <button
            type="button"
            onClick={() => {
              setHiddenViewActive(false);
              setActiveFolderId(null);
              setCategoryFilter('all');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition-colors cursor-pointer ${
              !hiddenViewActive && activeFolderId === null && categoryFilter === 'all'
                ? 'bg-blue-600/15 text-white border border-blue-500/30'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/50 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <HardDrive className="w-4 h-4 text-blue-400" />
              <span>All Files</span>
            </span>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {data?.stats.totalFiles ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setHiddenViewActive(false);
              setActiveFolderId(null);
              setCategoryFilter('image');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition-colors cursor-pointer ${
              !hiddenViewActive && activeFolderId === null && categoryFilter === 'image'
                ? 'bg-blue-600/15 text-white border border-blue-500/30'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/50 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <ImageIcon className="w-4 h-4 text-blue-400" />
              <span>Images</span>
            </span>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {data?.stats.totalImages ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setHiddenViewActive(false);
              setActiveFolderId(null);
              setCategoryFilter('audio');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition-colors cursor-pointer ${
              !hiddenViewActive && activeFolderId === null && categoryFilter === 'audio'
                ? 'bg-blue-600/15 text-white border border-blue-500/30'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/50 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Music className="w-4 h-4 text-blue-400" />
              <span>Audio</span>
            </span>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {data?.stats.totalAudio ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={handleOpenHiddenSection}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition-colors cursor-pointer ${
              hiddenViewActive
                ? 'bg-blue-600/15 text-white border border-blue-500/30'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/50 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <EyeOff className="w-4 h-4 text-blue-400" />
              <span>Hidden Files</span>
            </span>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {data?.stats.hiddenFiles ?? 0}
            </span>
          </button>
        </div>

        {/* Folders list */}
        <div className="space-y-1">
          <div className="px-3 flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">Folders</span>
            <button
              type="button"
              onClick={() => setCreateFolderOpen(true)}
              className="text-xs text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>

          {data?.folders.length === 0 ? (
            <p className="px-3 py-2 text-xs text-slate-500">No folders yet</p>
          ) : (
            data?.folders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => {
                  setHiddenViewActive(false);
                  setActiveFolderId(folder.id);
                  setCategoryFilter('all');
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-colors cursor-pointer ${
                  !hiddenViewActive && activeFolderId === folder.id
                    ? 'bg-blue-600/15 text-white border border-blue-500/30'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Folder className="w-4 h-4 text-blue-400 shrink-0" />
                  <span className="truncate">{folder.name}</span>
                </span>
                <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0 ml-2">
                  {folder.fileCount}
                </span>
              </button>
            ))
          )}
        </div>
      </nav>

      {/* Bottom Vault Actions */}
      <div className="p-4 border-t border-slate-800/80 space-y-2">
        <button
          type="button"
          onClick={() => {
            setSwitchVaultOpen(true);
            setMobileMenuOpen(false);
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-blue-300 hover:text-white bg-blue-600/10 hover:bg-blue-600/20 border border-blue-500/25 transition-colors cursor-pointer"
        >
          <Users className="w-4 h-4 text-blue-400" />
          <span>Change Your User Name</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setSecurityModalOpen(true);
            setMobileMenuOpen(false);
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer"
        >
          <Shield className="w-4 h-4 text-blue-400" />
          <span>Vault Security</span>
        </button>
        <button
          type="button"
          onClick={onLockVault}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer"
        >
          <Lock className="w-4 h-4 text-slate-400" />
          <span>Lock &amp; Switch Vault</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-50 flex">
      {/* Accessible File & Archive Inputs (sr-only ensures reliable picker triggers on mobile & iframes) */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          if (picked.length > 0) {
            void handleUploadFiles(picked, false);
          }
        }}
      />
      <input
        ref={hiddenFileInputRef}
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          if (picked.length > 0) {
            void handleUploadFiles(picked, true);
          }
        }}
      />
      <input
        ref={archiveInputRef}
        type="file"
        accept=".zip,application/zip"
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) {
            void handleImportSavedZip(picked);
          }
        }}
      />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-800/80 bg-[#070D1D]/90 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#070D1D] border-r border-slate-800 h-full">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Bar */}
        <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#060B18]/85 backdrop-blur-md">
          <div className="px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation"
                className="lg:hidden w-9 h-9 rounded-xl border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 text-sm min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setHiddenViewActive(false);
                    setActiveFolderId(null);
                  }}
                  className="font-display font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  Vault #{session.userId}
                  {data?.displayName ? ` · ${data.displayName}` : ''}
                </button>
                <ChevronRight className="w-4 h-4 text-slate-600 shrink-0" />
                <span className="font-medium text-white truncate">
                  {hiddenViewActive ? 'Hidden Files' : activeFolder ? activeFolder.name : 'All Files'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="relative hidden sm:block w-56 md:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search files..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0A1124] border border-slate-800 focus:border-blue-500 focus:outline-none text-xs text-white placeholder:text-slate-500"
                />
              </div>

              <button
                type="button"
                onClick={() => void loadDashboard(true)}
                disabled={syncing}
                aria-label="Synchronize vault"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-800 hover:border-slate-600 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin text-blue-400' : ''}`} />
                <span className="hidden md:inline">Sync</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white shadow-md shadow-blue-600/20 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>ADD FILE</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-8">
          {/* Mobile Search */}
          <div className="sm:hidden relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search files..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0A1124] border border-slate-800 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
            />
          </div>

          {bannerError && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200 flex items-center justify-between gap-4">
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="text-xs text-red-300 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {uploadSuccessMessage && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-200 flex flex-wrap items-center justify-between gap-3">
              <span>{uploadSuccessMessage}</span>
              <div className="flex items-center gap-3">
                {uploadSuccessMessage.includes('Hidden ') ? (
                  <button
                    type="button"
                    onClick={handleOpenHiddenSection}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-xs font-semibold text-emerald-100 cursor-pointer"
                  >
                    Open Hidden Files
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      filesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-xs font-semibold text-emerald-100 cursor-pointer"
                  >
                    View in Files
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setUploadSuccessMessage(null)}
                  className="text-xs text-emerald-300 hover:text-white cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Active Upload Progress */}
          {uploadingCount > 0 && (
            <div className="glass-panel rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-white">
                  Uploading {uploadingCount} {uploadingCount === 1 ? 'file' : 'files'}
                  {activeFolder ? ` to ${activeFolder.name}` : ''}...
                </span>
                <span className="font-mono text-blue-400 tabular-nums">{uploadProgress}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Loading Skeleton */}
          {loading && !data ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="glass-surface rounded-2xl h-28 animate-pulse" />
                ))}
              </div>
              <div className="glass-surface rounded-2xl h-64 animate-pulse" />
            </div>
          ) : (
            <>
              {/* Personal Storage Dashboard KPIs (shown on Root Overview) */}
              {!activeFolder && (
                <section aria-label="Storage overview" className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    <div className="glass-panel rounded-2xl p-5 col-span-2 sm:col-span-1">
                      <p className="text-xs text-slate-400">Total Storage Used</p>
                      <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
                        {formatBytes(data?.stats.totalStorageBytes ?? 0)}
                      </p>
                      <div className="mt-3 space-y-1.5">
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-blue-500 rounded-full"
                            style={{ width: `${quotaPct}%` }}
                          />
                        </div>
                        <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                          {quotaPct}% of {formatBytes(data?.quotaBytes ?? 500 * 1024 * 1024)}
                        </p>
                      </div>
                    </div>

                    <div className="glass-panel rounded-2xl p-5">
                      <p className="text-xs text-slate-400">Total Files</p>
                      <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
                        {data?.stats.totalFiles ?? 0}
                      </p>
                      <p className="mt-2 text-xs text-slate-400">Synced in vault</p>
                    </div>

                    <div className="glass-panel rounded-2xl p-5">
                      <p className="text-xs text-slate-400">Total Images</p>
                      <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
                        {data?.stats.totalImages ?? 0}
                      </p>
                      <p className="mt-2 text-xs text-slate-400">JPG, PNG, WEBP</p>
                    </div>

                    <div className="glass-panel rounded-2xl p-5">
                      <p className="text-xs text-slate-400">Total Audio Files</p>
                      <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
                        {data?.stats.totalAudio ?? 0}
                      </p>
                      <p className="mt-2 text-xs text-slate-400">MP3, WAV, M4A</p>
                    </div>

                    <div className="glass-panel rounded-2xl p-5">
                      <p className="text-xs text-slate-400">Total Folders</p>
                      <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
                        {data?.stats.totalFolders ?? 0}
                      </p>
                      <p className="mt-2 text-xs text-slate-400">Custom directories</p>
                    </div>
                  </div>

                  {/* Recently Uploaded Files */}
                  {data && data.recentFiles.length > 0 && !searchQuery && categoryFilter === 'all' && (
                    <div className="space-y-3">
                      <h2 className="font-display text-base font-semibold text-white">
                        Recently Uploaded Files
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {data.recentFiles.map((file) => {
                          const Icon = getFileIcon(file.category);
                          return (
                            <motion.div
                              key={file.id}
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              className="glass-surface rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-blue-500/40 transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => setPreviewFile(file)}
                                className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
                              >
                                <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center text-blue-400 shrink-0">
                                  <Icon className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-white truncate">{file.name}</p>
                                  <p className="text-xs text-slate-400 tabular-nums mt-0.5">
                                    {formatBytes(file.sizeBytes)} · {formatUploadDate(file.createdAt)}
                                  </p>
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleDownloadFile(file)}
                                aria-label={`Download ${file.name}`}
                                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                            </motion.div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Large Drag & Drop + ADD FILE / HIDE FILE Upload Zone */}
              <section
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  if (e.dataTransfer.files?.length) {
                    void handleUploadFiles(e.dataTransfer.files, hiddenViewActive);
                  }
                }}
                className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-5 ${
                  dragActive
                    ? 'border-blue-400 bg-blue-600/15'
                    : 'border-slate-700/80 bg-[#0A1228]/60 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-4 text-center sm:text-left flex-col sm:flex-row">
                  <div className="w-12 h-12 rounded-2xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                    <UploadCloud className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-semibold text-white">
                      {hiddenViewActive
                        ? 'Upload directly into Hidden Files'
                        : activeFolder
                          ? `Upload directly to "${activeFolder.name}"`
                          : 'Upload or hide files in your cloud vault'}
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-slate-400">
                      Use <strong className="text-slate-200">+ ADD FILE</strong> to show files in
                      Files, or <strong className="text-slate-200">+ HIDE FILE</strong> to keep
                      them private in password-locked Hidden Files.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center sm:justify-end gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-5 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-bold text-white shadow-lg shadow-blue-600/25 inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-5 h-5" />
                    <span>ADD FILE</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => hiddenFileInputRef.current?.click()}
                    className="px-4 py-3.5 rounded-xl border border-slate-700/80 bg-[#070D1D] hover:border-blue-500/60 text-sm font-semibold text-slate-100 hover:text-white inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <EyeOff className="w-4 h-4 text-blue-400" />
                    <span>HIDE FILE</span>
                  </button>
                </div>
              </section>

              {activeFolder && (
                <div className="glass-surface rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => setActiveFolderId(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-700/80 hover:border-slate-500 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                    >
                      Back to All Files
                    </button>
                    <div className="min-w-0">
                      <h2 className="font-display text-lg font-bold text-white truncate">
                        {activeFolder.name}
                      </h2>
                      <p className="text-xs text-slate-400 tabular-nums">
                        {activeFolder.fileCount} {activeFolder.fileCount === 1 ? 'file' : 'files'} ·{' '}
                        {formatBytes(activeFolder.sizeBytes)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRenamingFolder(activeFolder)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700/80 hover:border-slate-500 text-xs text-slate-200 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Rename Folder</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingFolder(activeFolder)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/30 hover:bg-red-500/15 text-xs text-red-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Folder</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Files / Hidden Files Section */}
              <section id="vault-files-section" ref={filesSectionRef} className="space-y-4">
                {hiddenViewActive && (
                  <div className="glass-surface rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4 border border-blue-500/30">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                        <EyeOff className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="font-display text-base font-semibold text-white">
                          Hidden Files (Unlocked)
                        </h2>
                        <p className="text-xs text-slate-400">
                          These files are kept out of your main Files list, search, and ZIP backups.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => hiddenFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Hidden File</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleLockHiddenSection}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700/80 hover:border-slate-500 text-xs font-medium text-slate-200 cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Lock &amp; Back to Files</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h2 className="font-display text-base font-semibold text-white">
                      {hiddenViewActive
                        ? 'Hidden Files'
                        : activeFolder
                          ? `Files in ${activeFolder.name}`
                          : 'Files'}
                    </h2>
                    <div className="flex items-center gap-1.5 p-1 bg-[#0A1228] border border-slate-800 rounded-xl overflow-x-auto">
                      {(
                        [
                          ['all', 'All'],
                          ['image', 'Images'],
                          ['audio', 'Audio'],
                          ['video', 'Video'],
                          ['pdf', 'PDF'],
                          ['document', 'Docs'],
                          ['archive', 'ZIP'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setCategoryFilter(key)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            categoryFilter === key
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end md:self-auto">
                    <span className="text-xs text-slate-400 tabular-nums mr-1">
                      {activeFiles.length} {activeFiles.length === 1 ? 'item' : 'items'}
                    </span>
                    <div className="flex items-center p-1 bg-[#0A1228] border border-slate-800 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setViewMode('list')}
                        aria-label="List view"
                        className={`p-1.5 rounded-lg cursor-pointer ${
                          viewMode === 'list' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <List className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        aria-label="Grid view"
                        className={`p-1.5 rounded-lg cursor-pointer ${
                          viewMode === 'grid' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <LayoutGrid className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {activeFiles.length === 0 ? (
                  <div className="glass-surface rounded-2xl p-10 text-center space-y-4">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-800/80 border border-slate-700/70 flex items-center justify-center text-slate-400">
                      {hiddenViewActive ? (
                        <EyeOff className="w-6 h-6" />
                      ) : (
                        <FileIcon className="w-6 h-6" />
                      )}
                    </div>
                    <div>
                      <p className="font-display text-base font-semibold text-white">
                        {searchQuery || categoryFilter !== 'all'
                          ? 'No files match your current filter'
                          : hiddenViewActive
                            ? 'No hidden files yet'
                            : activeFolder
                              ? `"${activeFolder.name}" is empty`
                              : 'Your vault is empty'}
                      </p>
                      <p className="mt-1 text-sm text-slate-400">
                        {searchQuery || categoryFilter !== 'all'
                          ? 'Clear your search or switch file categories to see more items.'
                          : hiddenViewActive
                            ? 'Click + HIDE FILE to upload directly here, or click the Hide icon on any file in Files.'
                            : 'Click + ADD FILE to show files here, or + HIDE FILE to keep them private in Hidden Files.'}
                      </p>
                    </div>
                    {!searchQuery && categoryFilter === 'all' && (
                      <button
                        type="button"
                        onClick={() =>
                          hiddenViewActive
                            ? hiddenFileInputRef.current?.click()
                            : fileInputRef.current?.click()
                        }
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white cursor-pointer"
                      >
                        {hiddenViewActive ? <EyeOff className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                        <span>{hiddenViewActive ? 'HIDE FILE' : 'ADD FILE'}</span>
                      </button>
                    )}
                  </div>
                ) : viewMode === 'list' ? (
                  <div className="glass-panel rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                            <th className="py-3.5 px-5">File Name</th>
                            <th className="py-3.5 px-4">Type</th>
                            {!activeFolder && <th className="py-3.5 px-4 hidden md:table-cell">Folder</th>}
                            <th className="py-3.5 px-4 text-right">Size</th>
                            <th className="py-3.5 px-4 hidden sm:table-cell text-right">Uploaded</th>
                            <th className="py-3.5 px-5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 text-sm">
                          {activeFiles.map((file) => {
                            const Icon = getFileIcon(file.category);
                            const folderLabel = file.folderId
                              ? folderNameMap.get(file.folderId) ?? 'Folder'
                              : 'All Files';
                            return (
                              <tr
                                key={file.id}
                                className="hover:bg-slate-800/35 transition-colors"
                              >
                                <td className="py-3 px-5 max-w-[240px] sm:max-w-xs">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewFile(file)}
                                    className="flex items-center gap-3 min-w-0 text-left group cursor-pointer w-full"
                                  >
                                    <div className="w-8 h-8 rounded-lg bg-blue-600/15 border border-blue-500/25 flex items-center justify-center text-blue-400 shrink-0">
                                      <Icon className="w-4 h-4" />
                                    </div>
                                    <span className="font-medium text-white group-hover:text-blue-300 truncate transition-colors">
                                      {file.name}
                                    </span>
                                  </button>
                                </td>
                                <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">
                                  {formatCategoryLabel(file.category)}
                                </td>
                                {!activeFolder && (
                                  <td className="py-3 px-4 text-xs text-slate-400 hidden md:table-cell truncate max-w-[140px]">
                                    {hiddenViewActive ? 'Hidden Vault' : folderLabel}
                                  </td>
                                )}
                                <td className="py-3 px-4 text-xs font-mono text-slate-300 text-right tabular-nums whitespace-nowrap">
                                  {formatBytes(file.sizeBytes)}
                                </td>
                                <td className="py-3 px-4 text-xs text-slate-400 hidden sm:table-cell text-right tabular-nums whitespace-nowrap">
                                  {formatUploadDate(file.createdAt)}
                                </td>
                                <td className="py-3 px-5">
                                  <div className="flex items-center justify-end gap-1">
                                    {file.previewable && (
                                      <button
                                        type="button"
                                        onClick={() => setPreviewFile(file)}
                                        title="Preview"
                                        aria-label={`Preview ${file.name}`}
                                        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                                      >
                                        <Eye className="w-4 h-4" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => void handleDownloadFile(file)}
                                      title="Download"
                                      aria-label={`Download ${file.name}`}
                                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                                    >
                                      <Download className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleToggleFileHidden(file, !hiddenViewActive)}
                                      title={hiddenViewActive ? 'Restore to Files' : 'Hide from Files'}
                                      aria-label={
                                        hiddenViewActive ? `Restore ${file.name} to Files` : `Hide ${file.name}`
                                      }
                                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-blue-300 hover:bg-blue-600/15 cursor-pointer"
                                    >
                                      {hiddenViewActive ? (
                                        <Eye className="w-4 h-4" />
                                      ) : (
                                        <EyeOff className="w-4 h-4" />
                                      )}
                                    </button>
                                    {!hiddenViewActive && (
                                      <button
                                        type="button"
                                        onClick={() => setMovingFile(file)}
                                        title="Move to folder"
                                        aria-label={`Move ${file.name}`}
                                        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                                      >
                                        <FolderInput className="w-4 h-4" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setRenamingFile(file)}
                                      title="Rename"
                                      aria-label={`Rename ${file.name}`}
                                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteFile(file)}
                                      title="Delete"
                                      aria-label={`Delete ${file.name}`}
                                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-300 hover:bg-red-500/10 cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {activeFiles.map((file) => {
                      const Icon = getFileIcon(file.category);
                      return (
                        <div
                          key={file.id}
                          className="glass-panel rounded-2xl p-4 flex flex-col justify-between gap-4 hover:border-blue-500/40 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewFile(file)}
                            className="flex items-start gap-3 text-left cursor-pointer"
                          >
                            <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center text-blue-400 shrink-0">
                              <Icon className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">{file.name}</p>
                              <p className="text-xs text-slate-400 mt-1 tabular-nums">
                                {formatCategoryLabel(file.category)} · {formatBytes(file.sizeBytes)}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                {formatUploadDate(file.createdAt)}
                              </p>
                            </div>
                          </button>

                          <div className="pt-3 border-t border-slate-800/70 flex items-center justify-between gap-1">
                            {file.previewable ? (
                              <button
                                type="button"
                                onClick={() => setPreviewFile(file)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-blue-300 hover:bg-blue-600/15 cursor-pointer inline-flex items-center gap-1"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Preview</span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-500 px-1">No preview</span>
                            )}
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDownloadFile(file)}
                                aria-label={`Download ${file.name}`}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleFileHidden(file, !hiddenViewActive)}
                                title={hiddenViewActive ? 'Restore to Files' : 'Hide from Files'}
                                aria-label={
                                  hiddenViewActive ? `Restore ${file.name} to Files` : `Hide ${file.name}`
                                }
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-blue-300 hover:bg-blue-600/15 cursor-pointer"
                              >
                                {hiddenViewActive ? (
                                  <Eye className="w-3.5 h-3.5" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {!hiddenViewActive && (
                                <button
                                  type="button"
                                  onClick={() => setMovingFile(file)}
                                  aria-label={`Move ${file.name}`}
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                                >
                                  <FolderInput className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setRenamingFile(file)}
                                aria-label={`Rename ${file.name}`}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteFile(file)}
                                aria-label={`Delete ${file.name}`}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-300 hover:bg-red-500/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Folders Section */}
              {!activeFolder && (
                <section className="space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="font-display text-base font-semibold text-white">Folders</h2>
                    <button
                      type="button"
                      onClick={() => setCreateFolderOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700/80 hover:border-blue-500/60 text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
                    >
                      <FolderPlus className="w-4 h-4 text-blue-400" />
                      <span>New Folder</span>
                    </button>
                  </div>

                  {data && data.folders.length === 0 ? (
                    <div className="glass-surface rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                      <p className="text-sm text-slate-400">
                        Organize uploads by creating custom folders for photos, audio, or documents.
                      </p>
                      <button
                        type="button"
                        onClick={() => setCreateFolderOpen(true)}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
                      >
                        Create First Folder
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {data?.folders.map((folder) => (
                        <div
                          key={folder.id}
                          className="glass-panel rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-blue-500/40 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => setActiveFolderId(folder.id)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center text-blue-400 shrink-0">
                              <Folder className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">{folder.name}</p>
                              <p className="text-xs text-slate-400 tabular-nums mt-0.5">
                                {folder.fileCount} {folder.fileCount === 1 ? 'file' : 'files'} ·{' '}
                                {formatBytes(folder.sizeBytes)}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setRenamingFolder(folder)}
                              aria-label={`Rename ${folder.name}`}
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingFolder(folder)}
                              aria-label={`Delete ${folder.name}`}
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-300 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Bottom-of-Page: Save as Files & Open on Another Device */}
              <section
                aria-label="Save to device and cross-device access"
                className="pt-4 border-t border-slate-800/80"
              >
                <div className="glass-panel rounded-2xl p-6 sm:p-8 space-y-6">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-white">
                        Save as Files &amp; Open on Another Device
                      </h2>
                      <p className="mt-1 text-sm text-slate-300 max-w-2xl">
                        Files added to MY VAULT stay privately inside your cloud vault (hidden from your
                        device&apos;s local Files app unless you save them). Use{' '}
                        <strong className="text-white">Save as Files (.zip)</strong> to save a local
                        copy to your device, or open this vault on another phone or computer.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <button
                        type="button"
                        disabled={exportingZip || (data?.stats.totalFiles ?? 0) === 0}
                        onClick={() => void handleSaveAllAsFiles()}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        <FileArchive className="w-4 h-4" />
                        <span>{exportingZip ? 'Saving Files...' : 'Save as Files (.zip)'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={importingZip}
                        onClick={() => archiveInputRef.current?.click()}
                        className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-700/80 hover:border-blue-500/60 text-xs sm:text-sm font-medium text-slate-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <UploadCloud className="w-4 h-4 text-blue-400" />
                        <span>{importingZip ? 'Opening Archive...' : 'Open Saved .zip'}</span>
                      </button>
                    </div>
                  </div>

                  {deviceStatusMessage && (
                    <div className="p-3.5 rounded-xl bg-blue-600/10 border border-blue-500/30 text-xs text-blue-200 flex items-center justify-between gap-3">
                      <span>{deviceStatusMessage}</span>
                      <button
                        type="button"
                        onClick={() => setDeviceStatusMessage(null)}
                        className="text-blue-300 hover:text-white cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2 border-t border-slate-800/70">
                    {/* User Name & Identity */}
                    <form onSubmit={handleSaveUserName} className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="vault-display-name-bottom"
                          className="flex items-center gap-2 text-xs font-medium text-slate-300"
                        >
                          <User className="w-3.5 h-3.5 text-blue-400" />
                          <span>User Name saved on this vault (USER ID #{session.userId})</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => setSwitchVaultOpen(true)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Change Your User Name</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <input
                          id="vault-display-name-bottom"
                          type="text"
                          maxLength={50}
                          value={userNameDraft}
                          onChange={(e) => setUserNameDraft(e.target.value)}
                          placeholder="Enter your name (e.g. Alex Morgan)"
                          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                        />
                        <button
                          type="submit"
                          disabled={savingUserName}
                          className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {savingUserName ? 'Saving...' : 'Save Name'}
                        </button>
                      </div>
                      <p className="text-xs text-slate-400">
                        Press <strong className="text-slate-200">Change Your User Name</strong> to
                        enter another person&apos;s User Name and password and switch directly into
                        their vault.
                      </p>
                    </form>

                    {/* Open on Another Device */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                        <Smartphone className="w-3.5 h-3.5 text-blue-400" />
                        <span>Open on another phone or computer</span>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#070D1D] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs text-slate-300">
                            Press <strong className="text-white">ADD / ENTER</strong> and type USER ID{' '}
                            <span className="font-mono text-blue-300">{session.userId}</span>
                            {data?.displayName ? (
                              <span>
                                {' '}
                                ({data.displayName})
                              </span>
                            ) : null}
                          </p>
                          <p className="text-xs font-mono text-slate-500 truncate">
                            {typeof window !== 'undefined' ? window.location.origin : ''}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleCopyDeviceAccess()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {copiedDeviceLink ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy Device Info</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <TextPromptModal
        open={createFolderOpen}
        title="Create new folder"
        label="Folder Name"
        initialValue=""
        placeholder="e.g. Travel Photos"
        submitLabel="Create Folder"
        onClose={() => setCreateFolderOpen(false)}
        onSubmit={async (name) => {
          await createFolder(session.token, name);
          await loadDashboard(true);
        }}
      />

      <TextPromptModal
        open={Boolean(renamingFolder)}
        title="Rename folder"
        label="Folder Name"
        initialValue={renamingFolder?.name ?? ''}
        placeholder="Enter folder name"
        submitLabel="Save Name"
        onClose={() => setRenamingFolder(null)}
        onSubmit={async (name) => {
          if (!renamingFolder) return;
          await renameFolder(session.token, renamingFolder.id, name);
          await loadDashboard(true);
        }}
      />

      <DeleteFolderModal
        folder={deletingFolder}
        onClose={() => setDeletingFolder(null)}
        onConfirm={async (folderId, mode) => {
          await deleteFolder(session.token, folderId, mode);
          if (activeFolderId === folderId) {
            setActiveFolderId(null);
          }
          await loadDashboard(true);
        }}
      />

      <TextPromptModal
        open={Boolean(renamingFile)}
        title="Rename file"
        label="File Name"
        initialValue={renamingFile?.name ?? ''}
        placeholder="Enter file name"
        submitLabel="Rename File"
        onClose={() => setRenamingFile(null)}
        onSubmit={async (name) => {
          if (!renamingFile) return;
          await updateFile(session.token, renamingFile.id, { name });
          await loadDashboard(true);
        }}
      />

      <MoveFileModal
        file={movingFile}
        folders={data?.folders ?? []}
        onClose={() => setMovingFile(null)}
        onMove={async (fileId, folderId) => {
          await updateFile(session.token, fileId, { folderId });
          await loadDashboard(true);
        }}
      />

      <FilePreviewModal
        file={previewFile}
        token={session.token}
        onClose={() => setPreviewFile(null)}
        onDownload={(file) => void handleDownloadFile(file)}
      />

      <SecurityModal
        open={securityModalOpen}
        userId={session.userId}
        onClose={() => setSecurityModalOpen(false)}
        onChangePasscode={async (currentPasscode, newPasscode) => {
          await changeVaultPasscode(session.token, currentPasscode, newPasscode);
        }}
      />

      <SwitchVaultModal
        open={switchVaultOpen}
        token={session.token}
        currentUserId={session.userId}
        currentDisplayName={data?.displayName || session.displayName || ''}
        onClose={() => setSwitchVaultOpen(false)}
        onSwitched={(nextSession) => onSwitchVault(nextSession)}
        onRenamed={() => loadDashboard(true)}
      />

      <UnlockHiddenModal
        open={unlockHiddenOpen}
        token={session.token}
        userId={session.userId}
        hiddenCount={data?.stats.hiddenFiles ?? 0}
        onClose={() => setUnlockHiddenOpen(false)}
        onUnlocked={(unlockedFiles) => {
          setHiddenFiles(unlockedFiles);
          setActiveFolderId(null);
          setHiddenViewActive(true);
        }}
      />
    </div>
  );
}
