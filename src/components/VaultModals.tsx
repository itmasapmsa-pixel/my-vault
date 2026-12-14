import { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Check, Eye, EyeOff, Folder, KeyRound, Lock, User, Users, X } from 'lucide-react';
import { fetchHiddenFiles, unlockVaultByCredential, updateVaultProfile } from '../lib/vaultApi';
import type { VaultFile, VaultFolder, VaultSession } from '../types/vault';

interface TextPromptModalProps {
  open: boolean;
  title: string;
  label: string;
  initialValue: string;
  placeholder: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (value: string) => Promise<void>;
}

export function TextPromptModal({
  open,
  title,
  label,
  initialValue,
  placeholder,
  submitLabel,
  onClose,
  onSubmit,
}: TextPromptModalProps) {
  const [value, setValue] = useState(initialValue);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setError(null);
      setLoading(false);
    }
  }, [open, initialValue]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setError('This field cannot be empty.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await onSubmit(trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030712]/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <form onSubmit={handleSubmit} className="glass-panel rounded-2xl w-full max-w-md p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">{label}</label>
          <input
            type="text"
            autoFocus
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            placeholder={placeholder}
            className="w-full px-4 py-2.5 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 text-sm text-white placeholder:text-slate-500"
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-700/80 hover:border-slate-500 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || !value.trim()}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white cursor-pointer"
          >
            {loading ? 'Saving...' : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

interface MoveFileModalProps {
  file: VaultFile | null;
  folders: VaultFolder[];
  onClose: () => void;
  onMove: (fileId: string, folderId: string | null) => Promise<void>;
}

export function MoveFileModal({ file, folders, onClose, onMove }: MoveFileModalProps) {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (file) {
      setSelectedFolderId(file.folderId);
      setError(null);
      setLoading(false);
    }
  }, [file]);

  if (!file) return null;

  const handleConfirm = async () => {
    setLoading(true);
    setError(null);
    try {
      await onMove(file.id, selectedFolderId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to move file.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030712]/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="glass-panel rounded-2xl w-full max-w-md p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-semibold text-white">Move file</h3>
            <p className="text-xs text-slate-400 truncate mt-0.5">{file.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          <button
            type="button"
            onClick={() => setSelectedFolderId(null)}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-sm transition-colors cursor-pointer ${
              selectedFolderId === null
                ? 'bg-blue-600/15 border-blue-500/60 text-white'
                : 'bg-[#070D1D] border-slate-800 text-slate-300 hover:border-slate-600'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Folder className="w-4 h-4 text-blue-400" />
              <span>All Files (Root)</span>
            </span>
            {selectedFolderId === null && <Check className="w-4 h-4 text-blue-400" />}
          </button>

          {folders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => setSelectedFolderId(folder.id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-sm transition-colors cursor-pointer ${
                selectedFolderId === folder.id
                  ? 'bg-blue-600/15 border-blue-500/60 text-white'
                  : 'bg-[#070D1D] border-slate-800 text-slate-300 hover:border-slate-600'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Folder className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="truncate">{folder.name}</span>
              </span>
              {selectedFolderId === folder.id && <Check className="w-4 h-4 text-blue-400 shrink-0" />}
            </button>
          ))}
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-700/80 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleConfirm}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer"
          >
            {loading ? 'Moving...' : 'Move Here'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface DeleteFolderModalProps {
  folder: VaultFolder | null;
  onClose: () => void;
  onConfirm: (folderId: string, mode: 'move_to_root' | 'delete_files') => Promise<void>;
}

export function DeleteFolderModal({ folder, onClose, onConfirm }: DeleteFolderModalProps) {
  const [loading, setLoading] = useState(false);

  if (!folder) return null;

  const handleDelete = async (mode: 'move_to_root' | 'delete_files') => {
    setLoading(true);
    try {
      await onConfirm(folder.id, mode);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030712]/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="glass-panel rounded-2xl w-full max-w-md p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h3 className="font-display text-lg font-semibold text-white">Delete folder</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-300">
          Folder <span className="font-semibold text-white">"{folder.name}"</span> contains{' '}
          <span className="font-mono text-white tabular-nums">{folder.fileCount}</span>{' '}
          {folder.fileCount === 1 ? 'file' : 'files'}. Choose how you want to handle its contents:
        </p>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => handleDelete('move_to_root')}
            className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            Delete folder &amp; keep files in All Files
          </button>
          {folder.fileCount > 0 && (
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDelete('delete_files')}
              className="w-full py-2.5 px-4 rounded-xl bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-xs font-semibold text-red-200 transition-colors cursor-pointer"
            >
              Delete folder &amp; permanently delete all {folder.fileCount} files
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="w-full py-2 px-4 rounded-xl border border-slate-700/80 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

interface SecurityModalProps {
  open: boolean;
  userId: string;
  onClose: () => void;
  onChangePasscode: (currentPasscode: string, newPasscode: string) => Promise<void>;
}

export function SecurityModal({ open, userId, onClose, onChangePasscode }: SecurityModalProps) {
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (open) {
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      setError(null);
      setSuccess(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasscode.length < 6) {
      setError('New passcode must be at least 6 characters.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setError('New passcodes do not match.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await onChangePasscode(currentPasscode, newPasscode);
      setSuccess(true);
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update passcode.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030712]/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="glass-panel rounded-2xl w-full max-w-md p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-blue-400" />
            <h3 className="font-display text-lg font-semibold text-white">
              Vault #{userId} Security
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-[#070D1D] border border-slate-800 text-xs text-slate-300 leading-relaxed">
          To access this vault from another phone or computer, open <strong className="text-white">MY VAULT</strong>,
          press <strong className="text-white">ADD / ENTER</strong>, enter USER ID{' '}
          <span className="font-mono text-blue-300">{userId}</span>, and enter your security passcode.
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Current Passcode
            </label>
            <input
              type="password"
              value={currentPasscode}
              onChange={(e) => {
                setCurrentPasscode(e.target.value);
                setError(null);
                setSuccess(false);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              New Passcode (min 6 characters)
            </label>
            <input
              type="password"
              value={newPasscode}
              onChange={(e) => {
                setNewPasscode(e.target.value);
                setError(null);
                setSuccess(false);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Confirm New Passcode
            </label>
            <input
              type="password"
              value={confirmPasscode}
              onChange={(e) => {
                setConfirmPasscode(e.target.value);
                setError(null);
                setSuccess(false);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
              <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Passcode updated successfully.</span>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-700/80 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={loading || !currentPasscode || newPasscode.length < 6}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white cursor-pointer"
            >
              {loading ? 'Updating...' : 'Update Passcode'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SwitchVaultModalProps {
  open: boolean;
  token: string;
  currentUserId: string;
  currentDisplayName: string;
  onClose: () => void;
  onSwitched: (nextSession: VaultSession) => void;
  onRenamed: () => Promise<void>;
}

export function SwitchVaultModal({
  open,
  token,
  currentUserId,
  currentDisplayName,
  onClose,
  onSwitched,
  onRenamed,
}: SwitchVaultModalProps) {
  const [mode, setMode] = useState<'switch' | 'rename'>('switch');
  const [otherIdentifier, setOtherIdentifier] = useState('');
  const [otherPassword, setOtherPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [newName, setNewName] = useState(currentDisplayName);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode('switch');
      setOtherIdentifier('');
      setOtherPassword('');
      setShowPassword(false);
      setNewName(currentDisplayName);
      setError(null);
      setLoading(false);
    }
  }, [open, currentDisplayName]);

  if (!open) return null;

  const handleEnterOtherVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otherIdentifier.trim()) {
      setError('Enter the other person’s User Name or 4-digit USER ID.');
      return;
    }
    if (!otherPassword) {
      setError('Enter the password for that vault.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await unlockVaultByCredential(otherIdentifier.trim(), otherPassword);
      onSwitched({
        userId: result.userId,
        displayName: result.displayName,
        token: result.token,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open that vault.');
    } finally {
      setLoading(false);
    }
  };

  const handleRenameCurrent = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await updateVaultProfile(token, newName);
      await onRenamed();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user name.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030712]/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="switch-vault-title"
    >
      <div className="glass-panel rounded-2xl w-full max-w-md p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-blue-400" />
            <h3 id="switch-vault-title" className="font-display text-lg font-semibold text-white">
              Change Your User Name
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-[#070D1D] border border-slate-800 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('switch');
              setError(null);
            }}
            className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'switch' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Enter Another Vault
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('rename');
              setError(null);
            }}
            className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'rename' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Edit My Name
          </button>
        </div>

        {mode === 'switch' ? (
          <form onSubmit={handleEnterOtherVault} className="space-y-4">
            <p className="text-xs text-slate-300 leading-relaxed">
              Enter another person&apos;s <strong className="text-white">User Name</strong> (or 4-digit{' '}
              <strong className="text-white">USER ID</strong>) and <strong className="text-white">Password</strong> to
              open their private vault directly.
            </p>

            <div>
              <label htmlFor="other-user-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                Person&apos;s User Name or 4-Digit USER ID
              </label>
              <input
                id="other-user-name"
                type="text"
                autoFocus
                maxLength={50}
                value={otherIdentifier}
                onChange={(e) => {
                  setOtherIdentifier(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. Alex Morgan or 5678"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div>
              <label htmlFor="other-user-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                Password / Passcode
              </label>
              <div className="relative">
                <input
                  id="other-user-password"
                  type={showPassword ? 'text' : 'password'}
                  value={otherPassword}
                  onChange={(e) => {
                    setOtherPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder="Enter their password"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-700/80 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || !otherIdentifier.trim() || !otherPassword}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white cursor-pointer"
              >
                <span>{loading ? 'Entering Vault...' : 'Enter Vault'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRenameCurrent} className="space-y-4">
            <p className="text-xs text-slate-300 leading-relaxed">
              Update the User Name saved on your current vault (<span className="font-mono text-blue-300">#{currentUserId}</span>).
            </p>

            <div>
              <label htmlFor="rename-current-user" className="block text-xs font-medium text-slate-300 mb-1.5">
                Your User Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="rename-current-user"
                  type="text"
                  autoFocus
                  maxLength={50}
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setError(null);
                  }}
                  placeholder="Enter your name"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-700/80 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white cursor-pointer"
              >
                {loading ? 'Saving...' : 'Save User Name'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

interface UnlockHiddenModalProps {
  open: boolean;
  token: string;
  userId: string;
  hiddenCount: number;
  onClose: () => void;
  onUnlocked: (files: VaultFile[]) => void;
}

export function UnlockHiddenModal({
  open,
  token,
  userId,
  hiddenCount,
  onClose,
  onUnlocked,
}: UnlockHiddenModalProps) {
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPasscode('');
      setShowPasscode(false);
      setLoading(false);
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode) {
      setError('Enter your vault password to view hidden files.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await fetchHiddenFiles(token, passcode);
      onUnlocked(result.files);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unlock hidden files.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030712]/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unlock-hidden-title"
    >
      <form onSubmit={handleSubmit} className="glass-panel rounded-2xl w-full max-w-md p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-blue-400" />
            <h3 id="unlock-hidden-title" className="font-display text-lg font-semibold text-white">
              Unlock Hidden Files
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          {hiddenCount === 1
            ? '1 file is currently hidden from your main Files list.'
            : `${hiddenCount} files are currently hidden from your main Files list.`}{' '}
          Enter your password for Vault <span className="font-mono text-blue-300">#{userId}</span> to reveal them.
        </p>

        <div>
          <label htmlFor="hidden-unlock-passcode" className="block text-xs font-medium text-slate-300 mb-1.5">
            Vault Password
          </label>
          <div className="relative">
            <input
              id="hidden-unlock-passcode"
              type={showPasscode ? 'text' : 'password'}
              autoFocus
              value={passcode}
              onChange={(e) => {
                setPasscode(e.target.value);
                setError(null);
              }}
              placeholder="Enter vault password"
              className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={() => setShowPasscode((prev) => !prev)}
              aria-label={showPasscode ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-700/80 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || !passcode}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white cursor-pointer"
          >
            <span>{loading ? 'Unlocking...' : 'Reveal Hidden Files'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
}

