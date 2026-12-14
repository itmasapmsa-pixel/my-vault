import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  FolderKanban,
  HardDriveUpload,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

interface WelcomeScreenProps {
  onOpenAuth: () => void;
}

export function WelcomeScreen({ onOpenAuth }: WelcomeScreenProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-50 vault-grid-bg flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="w-full border-b border-slate-800/70 bg-[#060B18]/80 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            MY VAULT
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a
              href="#security"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
            <a
              href="#sync"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Cross-Device
            </a>
            <a
              href="#formats"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              File Formats
            </a>
            <a
              href="#workflow"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-sm font-semibold text-white transition-all shadow-lg shadow-blue-600/25 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              ADD / ENTER
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <p className="text-sm font-medium text-blue-400 mb-4 tracking-wide">
                Private Personal Cloud Storage
              </p>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight text-white leading-[1.08] text-balance">
                Your files, locked behind your own 4-digit vault.
              </h1>

              <p className="mt-6 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                Store images, audio, videos, documents, and archives in a dedicated cloud vault.
                Sign in with your 4-digit USER ID and personal passcode from any phone or computer
                to pick up right where you left off.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-base font-semibold text-white transition-all shadow-xl shadow-blue-600/30 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <span>ADD / ENTER</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <a
                  href="#workflow"
                  className="inline-flex items-center px-5 py-3.5 rounded-xl border border-slate-700/80 hover:border-slate-500 text-sm font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap"
                >
                  Explore how vaults work
                </a>
              </div>

              <div className="mt-10 pt-6 border-t border-slate-800/80 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
                <span>4-digit numeric Vault ID</span>
                <span aria-hidden="true">·</span>
                <span>Passcode &amp; recovery key protection</span>
                <span aria-hidden="true">·</span>
                <span>Up to 50 MB per file</span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex"
            >
              <div className="glass-panel rounded-2xl overflow-hidden w-full min-h-[300px] lg:min-h-[420px] relative flex flex-col justify-end">
                {!imageError ? (
                  <img
                    src="/src/assets/images/vault_hero_monolith_1797242503325.jpg"
                    alt="Architectural dark glass and anodized titanium vault storage structure"
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-[#0B1633] via-[#091229] to-[#060B18] flex items-center justify-center">
                    <Lock className="w-16 h-16 text-blue-500/40" />
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-[#060B18]/95 via-[#060B18]/40 to-transparent" />

                <div className="relative z-10 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-mono text-blue-300 tracking-wide">
                      ISOLATED STORAGE ARCHITECTURE
                    </p>
                    <p className="mt-1.5 text-lg font-display font-semibold text-white">
                      Every 4-digit ID maps to an encrypted, private workspace.
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-2xl font-semibold text-white tabular-nums">
                      0000–9999
                    </span>
                    <p className="text-xs text-slate-300">Numeric Vault Keys</p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section id="security" className="max-w-7xl mx-auto px-6 py-12 border-t border-slate-800/70">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="glass-panel rounded-2xl p-6">
              <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center text-blue-400 mb-5">
                <Lock className="w-5 h-5" />
              </div>
              <h2 className="font-display text-lg font-semibold text-white">
                Two-layer vault access
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Pair your 4-digit numeric USER ID with a personal passcode and a one-time recovery
                key so nobody else can open your vault.
              </p>
            </div>

            <div id="sync" className="glass-panel rounded-2xl p-6">
              <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center text-blue-400 mb-5">
                <RefreshCw className="w-5 h-5" />
              </div>
              <h2 className="font-display text-lg font-semibold text-white">
                Cross-device sync
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Files and folders live in cloud server storage rather than browser memory, so any
                phone or laptop sees the exact same vault.
              </p>
            </div>

            <div id="formats" className="glass-panel rounded-2xl p-6">
              <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center text-blue-400 mb-5">
                <HardDriveUpload className="w-5 h-5" />
              </div>
              <h2 className="font-display text-lg font-semibold text-white">
                Multi-file uploads
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Upload batches of MP3 audio, JPG/PNG/WEBP photos, MP4 videos, PDFs, Word docs, and
                ZIP archives with live progress.
              </p>
            </div>

            <div className="glass-panel rounded-2xl p-6">
              <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center text-blue-400 mb-5">
                <FolderKanban className="w-5 h-5" />
              </div>
              <h2 className="font-display text-lg font-semibold text-white">
                Folders &amp; instant previews
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Create custom folders, move files cleanly between directories, rename items, and
                preview media right inside your vault.
              </p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="workflow" className="max-w-7xl mx-auto px-6 py-14 border-t border-slate-800/70">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
                Three steps from any device
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-300 max-w-2xl">
                No email sign-up clutter. Pick a memorable 4-digit USER ID, protect it with a
                passcode, and start organizing immediately.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start md:self-auto"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Open ADD / ENTER</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="glass-surface rounded-2xl p-6">
              <p className="font-mono text-xs text-blue-400 mb-2">01. Choose a 4-digit USER ID</p>
              <h3 className="font-display text-base font-semibold text-white">
                Digits only, 0000 to 9999
              </h3>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Enter an existing 4-digit ID such as <span className="font-mono text-white">2026</span> to
                unlock your files, or claim a fresh ID to initialize a new private space.
              </p>
            </div>

            <div className="glass-surface rounded-2xl p-6">
              <p className="font-mono text-xs text-blue-400 mb-2">02. Protect with a Passcode</p>
              <h3 className="font-display text-base font-semibold text-white">
                Hashed credentials &amp; recovery key
              </h3>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Every new vault requires a 6+ character passcode and issues a one-time recovery code
                so only the owner can unlock or reset access.
              </p>
            </div>

            <div className="glass-surface rounded-2xl p-6">
              <p className="font-mono text-xs text-blue-400 mb-2">03. Upload &amp; Sync Everywhere</p>
              <h3 className="font-display text-base font-semibold text-white">
                Private authenticated delivery
              </h3>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Files are never exposed on public links. Previews and downloads require an active
                vault session bound exclusively to your USER ID.
              </p>
            </div>
          </div>
        </section>

        {/* Bottom-of-Page: Save to Device & Open on Another Device */}
        <section className="max-w-7xl mx-auto px-6 pb-14">
          <div className="glass-panel rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                Already saved files on another device?
              </h2>
              <p className="mt-1.5 text-sm text-slate-300 max-w-2xl">
                Open your vault here by pressing ADD / ENTER with your 4-digit USER ID and
                passcode, or export and restore a full Save as Files (.zip) backup onto any phone
                or computer.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start md:self-auto"
            >
              <span>ADD / ENTER</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/70 py-6 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <span>MY VAULT — Personal Cloud Storage</span>
          <div className="flex items-center gap-4">
            <span>Strict 4-Digit Vault Isolation</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onOpenAuth}
              className="text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
            >
              ADD / ENTER
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
