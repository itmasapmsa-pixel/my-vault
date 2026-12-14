import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  checkVaultId,
  createVault,
  recoverVault,
  unlockVault,
  unlockVaultByCredential,
} from '../lib/vaultApi';
import type { VaultSession } from '../types/vault';

interface VaultAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (session: VaultSession) => void;
}

type AuthStep = 'enter-id' | 'create-passcode' | 'unlock-passcode' | 'recover-vault' | 'show-recovery';

export function VaultAuthModal({ open, onClose, onAuthenticated }: VaultAuthModalProps) {
  const [step, setStep] = useState<AuthStep>('enter-id');
  const [entryMode, setEntryMode] = useState<'id' | 'name'>('id');
  const [userId, setUserId] = useState('');
  const [loginName, setLoginName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState('');
  const [pendingSession, setPendingSession] = useState<VaultSession | null>(null);
  const [showPasscode, setShowPasscode] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setStep('enter-id');
      setEntryMode('id');
      setUserId('');
      setLoginName('');
      setDisplayName('');
      setPasscode('');
      setConfirmPasscode('');
      setRecoveryInput('');
      setIssuedRecoveryCode('');
      setPendingSession(null);
      setShowPasscode(false);
      setCopiedRecovery(false);
      setSavedConfirmed(false);
      setLoading(false);
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const isExactFourDigits = /^\d{4}$/.test(userId);

  const handleDigitInputChange = (raw: string) => {
    // Reject any letters or special characters: numbers only, max 4 digits
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 4);
    setUserId(digitsOnly);
    setError(null);
  };

  const handleCheckVaultId = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isExactFourDigits) {
      setError('USER ID must contain exactly 4 digits (numbers 0–9 only).');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await checkVaultId(userId);
      setPasscode('');
      setConfirmPasscode('');
      setStep(result.exists ? 'unlock-passcode' : 'create-passcode');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check USER ID.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passcode.length < 6) {
      setError('Security passcode must be at least 6 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setError('Passcodes do not match.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await createVault(userId, passcode, displayName);
      setPendingSession({ userId: result.userId, displayName: result.displayName, token: result.token });
      setIssuedRecoveryCode(result.recoveryCode);
      setSavedConfirmed(false);
      setCopiedRecovery(false);
      setStep('show-recovery');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create vault.');
    } finally {
      setLoading(false);
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode) {
      setError('Enter your vault security passcode.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await unlockVault(userId, passcode);
      onAuthenticated({ userId: result.userId, displayName: result.displayName, token: result.token });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect passcode.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecoverVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryInput.trim()) {
      setError('Enter your recovery code.');
      return;
    }
    if (passcode.length < 6) {
      setError('New passcode must be at least 6 characters.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await recoverVault(userId, recoveryInput, passcode);
      setPendingSession({ userId: result.userId, displayName: result.displayName, token: result.token });
      setIssuedRecoveryCode(result.recoveryCode);
      setSavedConfirmed(false);
      setCopiedRecovery(false);
      setStep('show-recovery');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vault recovery failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyRecovery = async () => {
    if (!issuedRecoveryCode) return;
    try {
      await navigator.clipboard.writeText(issuedRecoveryCode);
      setCopiedRecovery(true);
      setTimeout(() => setCopiedRecovery(false), 2000);
    } catch {
      // Clipboard may be restricted in some frames; code remains selectable on screen
    }
  };

  const handleCompleteRecoveryAck = () => {
    if (pendingSession) {
      onAuthenticated(pendingSession);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030712]/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-auth-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="glass-panel rounded-2xl w-full max-w-md p-6 sm:p-8 shadow-2xl relative"
      >
        {step !== 'show-recovery' && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="absolute top-5 right-5 w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* Step 1: Enter 4-digit USER ID or User Name & Password */}
        {step === 'enter-id' && (
          <div className="space-y-5">
            <div>
              <p className="text-xs font-mono text-blue-400 mb-1.5">ADD / ENTER VAULT</p>
              <h2 id="vault-auth-title" className="font-display text-2xl font-bold text-white">
                {entryMode === 'id' ? 'Enter your 4-digit USER ID' : 'Sign in with User Name'}
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-[#070D1D] border border-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setEntryMode('id');
                  setError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  entryMode === 'id' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                4-Digit USER ID
              </button>
              <button
                type="button"
                onClick={() => {
                  setEntryMode('name');
                  setPasscode('');
                  setError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  entryMode === 'name' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                User Name &amp; Password
              </button>
            </div>

            {entryMode === 'id' ? (
              <form onSubmit={handleCheckVaultId} className="space-y-5">
                <p className="text-sm text-slate-300">
                  Use exactly 4 numbers (such as <span className="font-mono text-white">1234</span> or{' '}
                  <span className="font-mono text-white">2026</span>). Letters and symbols are not allowed.
                </p>

                <div>
                  <label htmlFor="vault-user-id" className="block text-xs font-medium text-slate-300 mb-2">
                    USER ID (4 Digits Only)
                  </label>
                  <input
                    id="vault-user-id"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    autoFocus
                    maxLength={4}
                    value={userId}
                    onChange={(e) => handleDigitInputChange(e.target.value)}
                    placeholder="0000"
                    className="w-full px-4 py-3.5 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 font-mono text-2xl tracking-[0.55em] text-center text-white placeholder:text-slate-600 tabular-nums"
                  />
                  <div className="mt-2.5 flex items-center justify-between text-xs text-slate-400">
                    <span>Numbers 0–9 only</span>
                    <span className="font-mono tabular-nums">{userId.length} / 4 digits</span>
                  </div>
                </div>

                {error && (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!isExactFourDigits || loading}
                  className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {loading ? 'Checking Vault...' : 'Continue'}
                </button>
              </form>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!loginName.trim() || !passcode) {
                    setError('Enter both User Name and Password.');
                    return;
                  }
                  setLoading(true);
                  setError(null);
                  try {
                    const result = await unlockVaultByCredential(loginName.trim(), passcode);
                    onAuthenticated({
                      userId: result.userId,
                      displayName: result.displayName,
                      token: result.token,
                    });
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Invalid user name or password.');
                  } finally {
                    setLoading(false);
                  }
                }}
                className="space-y-4"
              >
                <p className="text-sm text-slate-300">
                  Enter a vault&apos;s saved User Name and Password to open it directly.
                </p>

                <div>
                  <label htmlFor="login-user-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                    User Name
                  </label>
                  <input
                    id="login-user-name"
                    type="text"
                    autoFocus
                    maxLength={50}
                    value={loginName}
                    onChange={(e) => {
                      setLoginName(e.target.value);
                      setError(null);
                    }}
                    placeholder="e.g. Alex Morgan"
                    className="w-full px-4 py-3 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label htmlFor="login-name-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Password / Passcode
                  </label>
                  <div className="relative">
                    <input
                      id="login-name-password"
                      type={showPasscode ? 'text' : 'password'}
                      value={passcode}
                      onChange={(e) => {
                        setPasscode(e.target.value);
                        setError(null);
                      }}
                      placeholder="Enter password"
                      className="w-full pl-4 pr-11 py-3 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 text-sm text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((prev) => !prev)}
                      aria-label={showPasscode ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 cursor-pointer"
                    >
                      {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || !loginName.trim() || !passcode}
                  className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {loading ? 'Entering Vault...' : 'Enter Vault'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Step 2A: Create New Vault Passcode */}
        {step === 'create-passcode' && (
          <form onSubmit={handleCreateVault} className="space-y-5">
            <button
              type="button"
              onClick={() => {
                setStep('enter-id');
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Change USER ID</span>
            </button>

            <div>
              <p className="text-xs font-mono text-blue-400 mb-1">NEW VAULT #{userId}</p>
              <h2 id="vault-auth-title" className="font-display text-2xl font-bold text-white">
                Set a security passcode
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">
                Vault #{userId} is available. Protect your files with a passcode so anyone entering
                your 4-digit ID cannot access your data without authorization.
              </p>
            </div>

            <div className="space-y-3.5">
              <div>
                <label htmlFor="create-display-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  User Name (Optional)
                </label>
                <input
                  id="create-display-name"
                  type="text"
                  maxLength={50}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Alex Morgan"
                  className="w-full px-4 py-3 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 text-sm text-white placeholder:text-slate-500"
                />
              </div>

              <div>
                <label htmlFor="create-passcode" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Security Passcode (min 6 characters)
                </label>
                <div className="relative">
                  <input
                    id="create-passcode"
                    type={showPasscode ? 'text' : 'password'}
                    autoFocus
                    value={passcode}
                    onChange={(e) => {
                      setPasscode(e.target.value);
                      setError(null);
                    }}
                    placeholder="Enter passcode or PIN"
                    className="w-full pl-4 pr-11 py-3 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 text-sm text-white placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasscode((prev) => !prev)}
                    aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 cursor-pointer"
                  >
                    {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="confirm-passcode" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Confirm Passcode
                </label>
                <input
                  id="confirm-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  value={confirmPasscode}
                  onChange={(e) => {
                    setConfirmPasscode(e.target.value);
                    setError(null);
                  }}
                  placeholder="Re-enter passcode"
                  className="w-full px-4 py-3 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 text-sm text-white placeholder:text-slate-500"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || passcode.length < 6 || confirmPasscode.length < 6}
              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {loading ? 'Creating Vault...' : `Create Vault #${userId}`}
            </button>
          </form>
        )}

        {/* Step 2B: Unlock Existing Vault */}
        {step === 'unlock-passcode' && (
          <form onSubmit={handleUnlockVault} className="space-y-5">
            <button
              type="button"
              onClick={() => {
                setStep('enter-id');
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Change USER ID</span>
            </button>

            <div>
              <p className="text-xs font-mono text-blue-400 mb-1">EXISTING VAULT #{userId}</p>
              <h2 id="vault-auth-title" className="font-display text-2xl font-bold text-white">
                Unlock your vault
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">
                Enter the security passcode for Vault #{userId} to synchronize your files on this device.
              </p>
            </div>

            <div>
              <label htmlFor="unlock-passcode" className="block text-xs font-medium text-slate-300 mb-1.5">
                Security Passcode
              </label>
              <div className="relative">
                <input
                  id="unlock-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  autoFocus
                  value={passcode}
                  onChange={(e) => {
                    setPasscode(e.target.value);
                    setError(null);
                  }}
                  placeholder="Enter your passcode"
                  className="w-full pl-4 pr-11 py-3 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 text-sm text-white placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((prev) => !prev)}
                  aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 cursor-pointer"
                >
                  {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !passcode}
              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>{loading ? 'Unlocking...' : `Unlock Vault #${userId}`}</span>
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setPasscode('');
                  setRecoveryInput('');
                  setError(null);
                  setStep('recover-vault');
                }}
                className="text-xs text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
              >
                Forgot passcode? Recover with Recovery Code
              </button>
            </div>
          </form>
        )}

        {/* Step 2C: Recover Vault */}
        {step === 'recover-vault' && (
          <form onSubmit={handleRecoverVault} className="space-y-5">
            <button
              type="button"
              onClick={() => {
                setStep('unlock-passcode');
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to unlock</span>
            </button>

            <div>
              <p className="text-xs font-mono text-blue-400 mb-1">ACCOUNT RECOVERY · #{userId}</p>
              <h2 id="vault-auth-title" className="font-display text-2xl font-bold text-white">
                Reset vault passcode
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">
                Enter the recovery code generated when Vault #{userId} was created, then set a new passcode.
              </p>
            </div>

            <div className="space-y-3.5">
              <div>
                <label htmlFor="recovery-code" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Recovery Code
                </label>
                <input
                  id="recovery-code"
                  type="text"
                  autoFocus
                  value={recoveryInput}
                  onChange={(e) => {
                    setRecoveryInput(e.target.value.toUpperCase());
                    setError(null);
                  }}
                  placeholder="MVLT-XXXX-XXXX-XXXX"
                  className="w-full px-4 py-3 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 font-mono text-sm text-white placeholder:text-slate-500"
                />
              </div>

              <div>
                <label htmlFor="new-passcode" className="block text-xs font-medium text-slate-300 mb-1.5">
                  New Security Passcode (min 6 characters)
                </label>
                <input
                  id="new-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  value={passcode}
                  onChange={(e) => {
                    setPasscode(e.target.value);
                    setError(null);
                  }}
                  placeholder="Choose a new passcode"
                  className="w-full px-4 py-3 rounded-xl bg-[#070D1D] border border-slate-700/80 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 text-sm text-white placeholder:text-slate-500"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !recoveryInput.trim() || passcode.length < 6}
              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>{loading ? 'Verifying...' : 'Recover & Unlock Vault'}</span>
            </button>
          </form>
        )}

        {/* Step 3: One-Time Recovery Code Display */}
        {step === 'show-recovery' && (
          <div className="space-y-5">
            <div className="w-11 h-11 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <ShieldCheck className="w-6 h-6" />
            </div>

            <div>
              <p className="text-xs font-mono text-blue-400 mb-1">VAULT #{userId} SECURED</p>
              <h2 id="vault-auth-title" className="font-display text-2xl font-bold text-white">
                Save your recovery code
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">
                Store this code somewhere safe. It is shown only once and lets you recover Vault #
                {userId} if you forget your passcode.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#070D1D] border border-slate-700/80 flex items-center justify-between gap-3">
              <code className="font-mono text-base sm:text-lg text-blue-300 select-all tracking-wider">
                {issuedRecoveryCode}
              </code>
              <button
                type="button"
                onClick={handleCopyRecovery}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                {copiedRecovery ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedRecovery ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <label className="flex items-start gap-3 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={savedConfirmed}
                onChange={(e) => setSavedConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-blue-500"
              />
              <span>I have saved this recovery code in a secure location.</span>
            </label>

            <button
              type="button"
              disabled={!savedConfirmed}
              onClick={handleCompleteRecoveryAck}
              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              Enter Vault #{userId}
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
