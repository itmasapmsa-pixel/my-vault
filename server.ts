import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import JSZip from 'jszip';
import multer from 'multer';

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Persistent vault storage root (confined strictly inside project directory)
const DATA_DIR = path.resolve(process.cwd(), 'vault_data');
const BLOBS_DIR = path.resolve(DATA_DIR, 'blobs');
const TMP_UPLOAD_DIR = path.resolve(DATA_DIR, 'tmp');
const DB_PATH = path.resolve(DATA_DIR, 'vaults.db');
const SECRET_PATH = path.resolve(DATA_DIR, '.token_secret');

fs.mkdirSync(BLOBS_DIR, { recursive: true });
fs.mkdirSync(TMP_UPLOAD_DIR, { recursive: true });

function loadOrCreateTokenSecret(): string {
  if (process.env.VAULT_TOKEN_SECRET) {
    return process.env.VAULT_TOKEN_SECRET;
  }
  try {
    if (fs.existsSync(SECRET_PATH)) {
      const existing = fs.readFileSync(SECRET_PATH, 'utf8').trim();
      if (existing.length >= 32) {
        return existing;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_PATH, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

// Signing key for stateless Bearer session tokens (persisted privately in vault_data/.token_secret if env not set)
const TOKEN_SECRET = loadOrCreateTokenSecret();
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB per file
const MAX_VAULT_QUOTA_BYTES = 500 * 1024 * 1024; // 500 MB per vault

// Initialize SQLite database
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS vaults (
    user_id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL DEFAULT '',
    passcode_hash TEXT NOT NULL,
    recovery_hash TEXT NOT NULL,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    vault_id TEXT NOT NULL REFERENCES vaults(user_id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_folders_vault ON folders(vault_id);

  CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    vault_id TEXT NOT NULL REFERENCES vaults(user_id) ON DELETE CASCADE,
    folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    category TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    storage_key TEXT NOT NULL,
    is_hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_files_vault ON files(vault_id);
  CREATE INDEX IF NOT EXISTS idx_files_folder ON files(vault_id, folder_id);
`);

try {
  db.exec(`ALTER TABLE vaults ADD COLUMN display_name TEXT NOT NULL DEFAULT ''`);
} catch {
  // Column already exists
}

try {
  db.exec(`ALTER TABLE files ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0`);
} catch {
  // Column already exists
}

// --- Security & Validation Helpers ---

function isValidVaultId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}$/.test(value);
}

function isValidPasscode(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 6 && value.length <= 128;
}

function isValidEntityId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(value);
}

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[\\/]+/g, '_')
    .trim();
  if (!cleaned) return 'untitled_file';
  return cleaned.slice(0, 200);
}

function sanitizeFolderName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[\\/]+/g, ' ')
    .trim();
  if (cleaned.length < 1 || cleaned.length > 80) return null;
  return cleaned;
}

function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[\\/]+/g, ' ')
    .trim()
    .slice(0, 50);
}

function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(secret, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function generateRecoveryCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(12);
  let raw = '';
  for (let i = 0; i < 12; i++) {
    raw += chars[bytes[i] % chars.length];
  }
  return `MVLT-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

function normalizeRecoveryCode(code: unknown): string {
  if (typeof code !== 'string') return '';
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

interface SessionPayload {
  vaultId: string;
  iat: number;
  exp: number;
}

function signSessionToken(vaultId: string): string {
  const now = Date.now();
  const payload: SessionPayload = {
    vaultId,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!isValidVaultId(parsed.vaultId) || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function resolveBlobPath(storageKey: string): string | null {
  if (!/^[a-f0-9-]{36}$/i.test(storageKey)) return null;
  const resolved = path.resolve(BLOBS_DIR, storageKey);
  if (!resolved.startsWith(BLOBS_DIR + path.sep)) return null;
  return resolved;
}

function classifyFile(mime: string, name: string): string {
  const lowerName = name.toLowerCase();
  const lowerMime = mime.toLowerCase();
  const ext = path.extname(lowerName);

  if (lowerMime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif'].includes(ext)) {
    return 'image';
  }
  if (lowerMime.startsWith('audio/') || ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.opus'].includes(ext)) {
    return 'audio';
  }
  if (lowerMime.startsWith('video/') || ['.mp4', '.webm', '.mov', '.mkv', '.avi', '.m4v'].includes(ext)) {
    return 'video';
  }
  if (lowerMime === 'application/pdf' || ext === '.pdf') {
    return 'pdf';
  }
  if (
    ['.doc', '.docx', '.odt', '.rtf', '.txt', '.md', '.csv', '.xls', '.xlsx', '.ppt', '.pptx'].includes(ext) ||
    lowerMime.includes('wordprocessingml') ||
    lowerMime.includes('msword') ||
    lowerMime.startsWith('text/')
  ) {
    return 'document';
  }
  if (['.zip', '.rar', '.7z', '.tar', '.gz'].includes(ext) || lowerMime.includes('zip') || lowerMime.includes('compressed')) {
    return 'archive';
  }
  return 'other';
}

function inferSafePreviewMime(mime: string, name: string): { previewable: boolean; safeMime: string } {
  const ext = path.extname(name.toLowerCase());
  const lowerMime = mime.toLowerCase();

  // Never render SVG, HTML, or XML inline on the app origin to avoid script execution
  if (['.svg', '.html', '.htm', '.xhtml', '.xml'].includes(ext) || lowerMime.includes('svg') || lowerMime.includes('html')) {
    if (ext === '.svg' || ext === '.html' || ext === '.htm' || ext === '.xml') {
      return { previewable: true, safeMime: 'text/plain; charset=utf-8' };
    }
    return { previewable: false, safeMime: 'application/octet-stream' };
  }

  if (['.jpg', '.jpeg'].includes(ext) || lowerMime === 'image/jpeg') return { previewable: true, safeMime: 'image/jpeg' };
  if (ext === '.png' || lowerMime === 'image/png') return { previewable: true, safeMime: 'image/png' };
  if (ext === '.webp' || lowerMime === 'image/webp') return { previewable: true, safeMime: 'image/webp' };
  if (ext === '.gif' || lowerMime === 'image/gif') return { previewable: true, safeMime: 'image/gif' };

  if (ext === '.mp3' || lowerMime === 'audio/mpeg') return { previewable: true, safeMime: 'audio/mpeg' };
  if (ext === '.wav' || lowerMime === 'audio/wav' || lowerMime === 'audio/x-wav') return { previewable: true, safeMime: 'audio/wav' };
  if (ext === '.ogg' || lowerMime === 'audio/ogg') return { previewable: true, safeMime: 'audio/ogg' };
  if (ext === '.m4a' || lowerMime === 'audio/mp4' || lowerMime === 'audio/x-m4a') return { previewable: true, safeMime: 'audio/mp4' };
  if (lowerMime.startsWith('audio/')) return { previewable: true, safeMime: lowerMime };

  if (ext === '.mp4' || lowerMime === 'video/mp4') return { previewable: true, safeMime: 'video/mp4' };
  if (ext === '.webm' || lowerMime === 'video/webm') return { previewable: true, safeMime: 'video/webm' };
  if (ext === '.mov' || lowerMime === 'video/quicktime') return { previewable: true, safeMime: 'video/mp4' };
  if (lowerMime.startsWith('video/')) return { previewable: true, safeMime: lowerMime };

  if (ext === '.pdf' || lowerMime === 'application/pdf') return { previewable: true, safeMime: 'application/pdf' };

  if (['.txt', '.md', '.csv', '.json', '.log', '.ts', '.tsx', '.js', '.css'].includes(ext) || lowerMime === 'text/plain') {
    return { previewable: true, safeMime: 'text/plain; charset=utf-8' };
  }

  return { previewable: false, safeMime: 'application/octet-stream' };
}

// --- Express App & Middleware ---

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

interface AuthenticatedRequest extends Request {
  vaultId?: string;
}

function requireVaultAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please enter your Vault ID and passcode.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please unlock your vault again.' });
    return;
  }
  const exists = db.prepare('SELECT user_id FROM vaults WHERE user_id = ?').get(payload.vaultId) as { user_id: string } | undefined;
  if (!exists) {
    res.status(401).json({ error: 'Vault not found.' });
    return;
  }
  req.vaultId = payload.vaultId;
  next();
}

// Multer temporary disk upload
const upload = multer({
  dest: TMP_UPLOAD_DIR,
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: 20,
  },
});

// --- Vault Auth Routes ---

// Check whether a 4-digit USER ID exists (does NOT expose any files or private data)
app.post('/api/vaults/check', (req: Request, res: Response) => {
  const { userId } = req.body ?? {};
  if (!isValidVaultId(userId)) {
    res.status(400).json({ error: 'USER ID must contain exactly 4 numeric digits (0-9).' });
    return;
  }
  const row = db.prepare('SELECT user_id, created_at FROM vaults WHERE user_id = ?').get(userId) as
    | { user_id: string; created_at: string }
    | undefined;
  res.json({
    exists: Boolean(row),
    userId,
  });
});

// Create a new private vault for a 4-digit USER ID with a security passcode
app.post('/api/vaults/create', (req: Request, res: Response) => {
  const { userId, passcode, displayName } = req.body ?? {};
  if (!isValidVaultId(userId)) {
    res.status(400).json({ error: 'USER ID must contain exactly 4 numeric digits (0-9).' });
    return;
  }
  if (!isValidPasscode(passcode)) {
    res.status(400).json({ error: 'Security passcode must be between 6 and 128 characters.' });
    return;
  }

  const existing = db.prepare('SELECT user_id FROM vaults WHERE user_id = ?').get(userId);
  if (existing) {
    res.status(409).json({ error: `Vault #${userId} already exists. Enter its passcode to unlock.` });
    return;
  }

  const safeDisplayName = sanitizeDisplayName(displayName);
  if (safeDisplayName) {
    const nameTaken = db
      .prepare('SELECT user_id FROM vaults WHERE LOWER(display_name) = LOWER(?)')
      .get(safeDisplayName);
    if (nameTaken) {
      res.status(409).json({ error: `User Name "${safeDisplayName}" is already in use. Choose another name.` });
      return;
    }
  }

  const recoveryCode = generateRecoveryCode();
  const passcodeHash = hashSecret(passcode);
  const recoveryHash = hashSecret(normalizeRecoveryCode(recoveryCode));
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO vaults (user_id, display_name, passcode_hash, recovery_hash, failed_attempts, locked_until, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, 0, ?, ?)`
  ).run(userId, safeDisplayName, passcodeHash, recoveryHash, now, now);

  const token = signSessionToken(userId);
  res.status(201).json({
    token,
    userId,
    displayName: safeDisplayName,
    recoveryCode,
  });
});

// Unlock an existing vault
app.post('/api/vaults/unlock', (req: Request, res: Response) => {
  const { userId, passcode } = req.body ?? {};
  if (!isValidVaultId(userId)) {
    res.status(400).json({ error: 'USER ID must contain exactly 4 numeric digits (0-9).' });
    return;
  }
  if (typeof passcode !== 'string' || passcode.length === 0 || passcode.length > 128) {
    res.status(400).json({ error: 'Please enter your vault passcode.' });
    return;
  }

  const vault = db
    .prepare('SELECT user_id, display_name, passcode_hash, failed_attempts, locked_until FROM vaults WHERE user_id = ?')
    .get(userId) as
    | { user_id: string; display_name: string; passcode_hash: string; failed_attempts: number; locked_until: number }
    | undefined;

  if (!vault) {
    res.status(404).json({ error: `Vault #${userId} has not been created yet.` });
    return;
  }

  const nowMs = Date.now();
  if (vault.locked_until > nowMs) {
    const waitSeconds = Math.ceil((vault.locked_until - nowMs) / 1000);
    res.status(429).json({
      error: `Too many incorrect attempts. Try again in ${waitSeconds}s.`,
      retryAfterSeconds: waitSeconds,
    });
    return;
  }

  const isMatch = verifySecret(passcode, vault.passcode_hash);
  if (!isMatch) {
    const nextAttempts = vault.failed_attempts + 1;
    const lockUntil = nextAttempts >= 5 ? nowMs + 60_000 : 0;
    db.prepare('UPDATE vaults SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE user_id = ?').run(
      nextAttempts >= 5 ? 0 : nextAttempts,
      lockUntil,
      new Date().toISOString(),
      userId
    );
    if (lockUntil > 0) {
      res.status(429).json({
        error: 'Too many incorrect passcode attempts. Vault locked for 60 seconds.',
        retryAfterSeconds: 60,
      });
      return;
    }
    res.status(401).json({
      error: `Incorrect passcode. ${5 - nextAttempts} attempts remaining before temporary lock.`,
    });
    return;
  }

  db.prepare('UPDATE vaults SET failed_attempts = 0, locked_until = 0, updated_at = ? WHERE user_id = ?').run(
    new Date().toISOString(),
    userId
  );

  const token = signSessionToken(userId);
  res.json({
    token,
    userId,
    displayName: vault.display_name || '',
  });
});

// Unlock a vault by User Name (or 4-digit USER ID) and Password/Passcode
app.post('/api/vaults/unlock-by-name', (req: Request, res: Response) => {
  const { identifier, passcode } = req.body ?? {};
  const rawIdentifier = typeof identifier === 'string' ? identifier.trim() : '';
  if (!rawIdentifier || rawIdentifier.length > 50) {
    res.status(400).json({ error: 'Please enter a User Name or 4-digit USER ID.' });
    return;
  }
  if (typeof passcode !== 'string' || passcode.length === 0 || passcode.length > 128) {
    res.status(400).json({ error: 'Please enter the vault password.' });
    return;
  }

  let vault:
    | { user_id: string; display_name: string; passcode_hash: string; failed_attempts: number; locked_until: number }
    | undefined;

  if (isValidVaultId(rawIdentifier)) {
    vault = db
      .prepare('SELECT user_id, display_name, passcode_hash, failed_attempts, locked_until FROM vaults WHERE user_id = ?')
      .get(rawIdentifier) as typeof vault;
  } else {
    const cleanName = sanitizeDisplayName(rawIdentifier);
    if (!cleanName) {
      res.status(400).json({ error: 'Please enter a valid User Name.' });
      return;
    }
    vault = db
      .prepare(
        "SELECT user_id, display_name, passcode_hash, failed_attempts, locked_until FROM vaults WHERE display_name != '' AND LOWER(display_name) = LOWER(?)"
      )
      .get(cleanName) as typeof vault;
  }

  if (!vault) {
    res.status(401).json({ error: 'Invalid user name or password.' });
    return;
  }

  const nowMs = Date.now();
  if (vault.locked_until > nowMs) {
    const waitSeconds = Math.ceil((vault.locked_until - nowMs) / 1000);
    res.status(429).json({
      error: `Too many incorrect attempts. Try again in ${waitSeconds}s.`,
      retryAfterSeconds: waitSeconds,
    });
    return;
  }

  const isMatch = verifySecret(passcode, vault.passcode_hash);
  if (!isMatch) {
    const nextAttempts = vault.failed_attempts + 1;
    const lockUntil = nextAttempts >= 5 ? nowMs + 60_000 : 0;
    db.prepare('UPDATE vaults SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE user_id = ?').run(
      nextAttempts >= 5 ? 0 : nextAttempts,
      lockUntil,
      new Date().toISOString(),
      vault.user_id
    );
    if (lockUntil > 0) {
      res.status(429).json({
        error: 'Too many incorrect attempts. Vault locked for 60 seconds.',
        retryAfterSeconds: 60,
      });
      return;
    }
    res.status(401).json({ error: 'Invalid user name or password.' });
    return;
  }

  db.prepare('UPDATE vaults SET failed_attempts = 0, locked_until = 0, updated_at = ? WHERE user_id = ?').run(
    new Date().toISOString(),
    vault.user_id
  );

  const token = signSessionToken(vault.user_id);
  res.json({
    token,
    userId: vault.user_id,
    displayName: vault.display_name || '',
  });
});

// Recover vault access using the one-time Recovery Code and set a new passcode
app.post('/api/vaults/recover', (req: Request, res: Response) => {
  const { userId, recoveryCode, newPasscode } = req.body ?? {};
  if (!isValidVaultId(userId)) {
    res.status(400).json({ error: 'USER ID must contain exactly 4 numeric digits (0-9).' });
    return;
  }
  const normalizedCode = normalizeRecoveryCode(recoveryCode);
  if (normalizedCode.length < 8 || normalizedCode.length > 32) {
    res.status(400).json({ error: 'Invalid recovery code format.' });
    return;
  }
  if (!isValidPasscode(newPasscode)) {
    res.status(400).json({ error: 'New passcode must be between 6 and 128 characters.' });
    return;
  }

  const vault = db
    .prepare('SELECT user_id, display_name, recovery_hash, failed_attempts, locked_until FROM vaults WHERE user_id = ?')
    .get(userId) as
    | { user_id: string; display_name: string; recovery_hash: string; failed_attempts: number; locked_until: number }
    | undefined;

  if (!vault) {
    res.status(404).json({ error: `Vault #${userId} does not exist.` });
    return;
  }

  const nowMs = Date.now();
  if (vault.locked_until > nowMs) {
    const waitSeconds = Math.ceil((vault.locked_until - nowMs) / 1000);
    res.status(429).json({ error: `Vault temporarily locked. Try again in ${waitSeconds}s.` });
    return;
  }

  if (!verifySecret(normalizedCode, vault.recovery_hash)) {
    const nextAttempts = vault.failed_attempts + 1;
    const lockUntil = nextAttempts >= 5 ? nowMs + 60_000 : 0;
    db.prepare('UPDATE vaults SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE user_id = ?').run(
      nextAttempts >= 5 ? 0 : nextAttempts,
      lockUntil,
      new Date().toISOString(),
      userId
    );
    res.status(401).json({ error: 'Recovery code did not match.' });
    return;
  }

  const nextRecoveryCode = generateRecoveryCode();
  const nextPasscodeHash = hashSecret(newPasscode);
  const nextRecoveryHash = hashSecret(normalizeRecoveryCode(nextRecoveryCode));
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE vaults
     SET passcode_hash = ?, recovery_hash = ?, failed_attempts = 0, locked_until = 0, updated_at = ?
     WHERE user_id = ?`
  ).run(nextPasscodeHash, nextRecoveryHash, now, userId);

  const token = signSessionToken(userId);
  res.json({
    token,
    userId,
    displayName: vault.display_name || '',
    recoveryCode: nextRecoveryCode,
  });
});

// Change passcode while authenticated
app.post('/api/vaults/change-passcode', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  const vaultId = req.vaultId!;
  const { currentPasscode, newPasscode } = req.body ?? {};
  if (typeof currentPasscode !== 'string' || !isValidPasscode(newPasscode)) {
    res.status(400).json({ error: 'Current passcode and a new passcode (6+ characters) are required.' });
    return;
  }

  const vault = db.prepare('SELECT passcode_hash FROM vaults WHERE user_id = ?').get(vaultId) as
    | { passcode_hash: string }
    | undefined;
  if (!vault || !verifySecret(currentPasscode, vault.passcode_hash)) {
    res.status(401).json({ error: 'Current passcode is incorrect.' });
    return;
  }

  const nextHash = hashSecret(newPasscode);
  db.prepare('UPDATE vaults SET passcode_hash = ?, updated_at = ? WHERE user_id = ?').run(
    nextHash,
    new Date().toISOString(),
    vaultId
  );

  res.json({ success: true });
});

// --- Dashboard & Sync Route ---

interface FileRecord {
  id: string;
  vault_id: string;
  folder_id: string | null;
  original_name: string;
  mime_type: string;
  category: string;
  size_bytes: number;
  storage_key: string;
  is_hidden?: number;
  created_at: string;
  updated_at: string;
}

interface FolderRecord {
  id: string;
  vault_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

function serializeFile(row: FileRecord) {
  const preview = inferSafePreviewMime(row.mime_type, row.original_name);
  return {
    id: row.id,
    folderId: row.folder_id,
    name: row.original_name,
    mimeType: row.mime_type,
    category: row.category,
    sizeBytes: row.size_bytes,
    previewable: preview.previewable,
    isHidden: Boolean(row.is_hidden),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

app.patch('/api/vaults/profile', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  const vaultId = req.vaultId!;
  const displayName = sanitizeDisplayName(req.body?.displayName);
  if (displayName) {
    const conflict = db
      .prepare('SELECT user_id FROM vaults WHERE LOWER(display_name) = LOWER(?) AND user_id != ?')
      .get(displayName, vaultId);
    if (conflict) {
      res.status(409).json({ error: `User Name "${displayName}" is already taken by another vault.` });
      return;
    }
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE vaults SET display_name = ?, updated_at = ? WHERE user_id = ?').run(
    displayName,
    now,
    vaultId
  );
  res.json({ userId: vaultId, displayName });
});

app.get('/api/vaults/dashboard', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  const vaultId = req.vaultId!;

  const vaultRow = db
    .prepare('SELECT display_name FROM vaults WHERE user_id = ?')
    .get(vaultId) as { display_name: string } | undefined;

  const folders = db
    .prepare('SELECT id, vault_id, name, created_at, updated_at FROM folders WHERE vault_id = ? ORDER BY name COLLATE NOCASE ASC')
    .all(vaultId) as unknown as FolderRecord[];

  const files = db
    .prepare('SELECT * FROM files WHERE vault_id = ? ORDER BY created_at DESC')
    .all(vaultId) as unknown as FileRecord[];

  let totalStorageBytes = 0;
  let totalImages = 0;
  let totalAudio = 0;
  let totalVideos = 0;
  let totalDocuments = 0;
  let hiddenFilesCount = 0;

  const visibleFiles: FileRecord[] = [];
  const folderCounts = new Map<string, { fileCount: number; sizeBytes: number }>();

  for (const file of files) {
    totalStorageBytes += file.size_bytes;
    if (file.is_hidden) {
      hiddenFilesCount++;
      continue;
    }

    visibleFiles.push(file);
    if (file.category === 'image') totalImages++;
    else if (file.category === 'audio') totalAudio++;
    else if (file.category === 'video') totalVideos++;
    else if (file.category === 'pdf' || file.category === 'document') totalDocuments++;

    if (file.folder_id) {
      const current = folderCounts.get(file.folder_id) ?? { fileCount: 0, sizeBytes: 0 };
      current.fileCount += 1;
      current.sizeBytes += file.size_bytes;
      folderCounts.set(file.folder_id, current);
    }
  }

  res.json({
    userId: vaultId,
    displayName: vaultRow?.display_name || '',
    quotaBytes: MAX_VAULT_QUOTA_BYTES,
    stats: {
      totalStorageBytes,
      totalFiles: visibleFiles.length,
      totalImages,
      totalAudio,
      totalVideos,
      totalDocuments,
      totalFolders: folders.length,
      hiddenFiles: hiddenFilesCount,
    },
    folders: folders.map((f) => {
      const counts = folderCounts.get(f.id) ?? { fileCount: 0, sizeBytes: 0 };
      return {
        id: f.id,
        name: f.name,
        fileCount: counts.fileCount,
        sizeBytes: counts.sizeBytes,
        createdAt: f.created_at,
        updatedAt: f.updated_at,
      };
    }),
    files: visibleFiles.map(serializeFile),
    recentFiles: visibleFiles.slice(0, 6).map(serializeFile),
  });
});

// Verify vault passcode before revealing hidden files
app.post('/api/vaults/hidden-files', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  const vaultId = req.vaultId!;
  const { passcode } = req.body ?? {};
  if (typeof passcode !== 'string' || passcode.length === 0 || passcode.length > 128) {
    res.status(400).json({ error: 'Enter your vault password to view hidden files.' });
    return;
  }

  const vault = db
    .prepare('SELECT passcode_hash, failed_attempts, locked_until FROM vaults WHERE user_id = ?')
    .get(vaultId) as { passcode_hash: string; failed_attempts: number; locked_until: number } | undefined;

  if (!vault) {
    res.status(404).json({ error: 'Vault not found.' });
    return;
  }

  const nowMs = Date.now();
  if (vault.locked_until > nowMs) {
    const waitSeconds = Math.ceil((vault.locked_until - nowMs) / 1000);
    res.status(429).json({
      error: `Too many incorrect attempts. Try again in ${waitSeconds}s.`,
      retryAfterSeconds: waitSeconds,
    });
    return;
  }

  if (!verifySecret(passcode, vault.passcode_hash)) {
    const nextAttempts = vault.failed_attempts + 1;
    const lockUntil = nextAttempts >= 5 ? nowMs + 60_000 : 0;
    db.prepare('UPDATE vaults SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE user_id = ?').run(
      nextAttempts >= 5 ? 0 : nextAttempts,
      lockUntil,
      new Date().toISOString(),
      vaultId
    );
    if (lockUntil > 0) {
      res.status(429).json({
        error: 'Too many incorrect attempts. Locked for 60 seconds.',
        retryAfterSeconds: 60,
      });
      return;
    }
    res.status(401).json({
      error: `Incorrect password. ${5 - nextAttempts} attempts remaining.`,
    });
    return;
  }

  db.prepare('UPDATE vaults SET failed_attempts = 0, locked_until = 0, updated_at = ? WHERE user_id = ?').run(
    new Date().toISOString(),
    vaultId
  );

  const hiddenRows = db
    .prepare('SELECT * FROM files WHERE vault_id = ? AND is_hidden = 1 ORDER BY created_at DESC')
    .all(vaultId) as unknown as FileRecord[];

  res.json({
    files: hiddenRows.map(serializeFile),
  });
});

// Export all visible vault folders & files as a single ZIP archive to save onto the user's device
app.get('/api/vaults/export-zip', requireVaultAuth, async (req: AuthenticatedRequest, res: Response) => {
  const vaultId = req.vaultId!;
  const vaultRow = db
    .prepare('SELECT display_name FROM vaults WHERE user_id = ?')
    .get(vaultId) as { display_name: string } | undefined;

  const folders = db
    .prepare('SELECT id, name FROM folders WHERE vault_id = ?')
    .all(vaultId) as unknown as Array<{ id: string; name: string }>;

  const files = db
    .prepare('SELECT * FROM files WHERE vault_id = ? AND is_hidden = 0 ORDER BY created_at ASC')
    .all(vaultId) as unknown as FileRecord[];

  const folderMap = new Map<string, string>();
  for (const folder of folders) {
    folderMap.set(folder.id, folder.name);
  }

  const zip = new JSZip();
  for (const folder of folders) {
    zip.folder(folder.name);
  }

  const usedPaths = new Set<string>();
  for (const file of files) {
    const blobPath = resolveBlobPath(file.storage_key);
    if (!blobPath || !fs.existsSync(blobPath)) continue;

    const folderPrefix = file.folder_id && folderMap.has(file.folder_id) ? `${folderMap.get(file.folder_id)}/` : '';
    let entryPath = `${folderPrefix}${file.original_name}`;
    if (usedPaths.has(entryPath)) {
      const ext = path.extname(file.original_name);
      const base = ext ? file.original_name.slice(0, -ext.length) : file.original_name;
      let counter = 2;
      while (usedPaths.has(`${folderPrefix}${base} (${counter})${ext}`)) {
        counter++;
      }
      entryPath = `${folderPrefix}${base} (${counter})${ext}`;
    }
    usedPaths.add(entryPath);
    zip.file(entryPath, fs.readFileSync(blobPath));
  }

  const archiveBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const nameSlug = vaultRow?.display_name
    ? `_${vaultRow.display_name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '')}`
    : '';
  const downloadName = `MY_VAULT_${vaultId}${nameSlug}.zip`;

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.setHeader('Content-Length', String(archiveBuffer.length));
  res.send(archiveBuffer);
});

// Import/restore files from a saved ZIP archive into the authenticated vault
app.post('/api/vaults/import-zip', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  upload.single('archive')(req, res, async (err: unknown) => {
    const cleanup = () => {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
    };

    if (err || !req.file) {
      cleanup();
      res.status(400).json({ error: 'Please select a valid .zip archive (up to 50 MB).' });
      return;
    }

    const vaultId = req.vaultId!;
    try {
      const buffer = fs.readFileSync(req.file.path);
      const zip = await JSZip.loadAsync(buffer);
      const entries = Object.values(zip.files).filter(
        (entry) => !entry.dir && !entry.name.startsWith('__MACOSX/') && !path.basename(entry.name).startsWith('._')
      );

      if (entries.length === 0) {
        cleanup();
        res.status(400).json({ error: 'The selected archive contains no files.' });
        return;
      }

      if (entries.length > 200) {
        cleanup();
        res.status(400).json({ error: 'Archive exceeds the 200-file import limit per batch.' });
        return;
      }

      const usageRow = db
        .prepare('SELECT COALESCE(SUM(size_bytes), 0) AS total FROM files WHERE vault_id = ?')
        .get(vaultId) as { total: number };

      let totalImportBytes = 0;
      const existingFolders = db
        .prepare('SELECT id, name FROM folders WHERE vault_id = ?')
        .all(vaultId) as unknown as Array<{ id: string; name: string }>;
      const folderCache = new Map<string, string>();
      for (const f of existingFolders) {
        folderCache.set(f.name.toLowerCase(), f.id);
      }

      const insertFolder = db.prepare(
        'INSERT INTO folders (id, vault_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      );
      const insertFile = db.prepare(
        `INSERT INTO files (id, vault_id, folder_id, original_name, mime_type, category, size_bytes, storage_key, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      const importedFiles: ReturnType<typeof serializeFile>[] = [];

      for (const entry of entries) {
        const content = await entry.async('nodebuffer');
        if (content.length > MAX_FILE_BYTES) {
          continue;
        }
        totalImportBytes += content.length;
        if (usageRow.total + totalImportBytes > MAX_VAULT_QUOTA_BYTES) {
          cleanup();
          res.status(413).json({ error: 'Importing this archive would exceed the 500 MB vault storage limit.' });
          return;
        }

        const segments = entry.name.split('/').filter((s) => s && s !== '.' && s !== '..');
        if (segments.length === 0) continue;

        const rawFileName = segments[segments.length - 1];
        const safeName = sanitizeFileName(rawFileName);
        let folderId: string | null = null;

        if (segments.length > 1) {
          const folderName = sanitizeFolderName(segments[0]);
          if (folderName) {
            const key = folderName.toLowerCase();
            if (folderCache.has(key)) {
              folderId = folderCache.get(key)!;
            } else {
              const newFolderId = crypto.randomUUID();
              const now = new Date().toISOString();
              insertFolder.run(newFolderId, vaultId, folderName, now, now);
              folderCache.set(key, newFolderId);
              folderId = newFolderId;
            }
          }
        }

        const id = crypto.randomUUID();
        const storageKey = crypto.randomUUID();
        const destPath = resolveBlobPath(storageKey);
        if (!destPath) continue;

        fs.writeFileSync(destPath, content);
        const category = classifyFile('application/octet-stream', safeName);
        const now = new Date().toISOString();
        insertFile.run(id, vaultId, folderId, safeName, 'application/octet-stream', category, content.length, storageKey, now, now);
        importedFiles.push(
          serializeFile({
            id,
            vault_id: vaultId,
            folder_id: folderId,
            original_name: safeName,
            mime_type: 'application/octet-stream',
            category,
            size_bytes: content.length,
            storage_key: storageKey,
            created_at: now,
            updated_at: now,
          })
        );
      }

      cleanup();
      res.status(201).json({ importedCount: importedFiles.length });
    } catch {
      cleanup();
      res.status(400).json({ error: 'Could not read the selected .zip archive.' });
    }
  });
});

// --- Folder Routes ---

app.post('/api/folders', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  const vaultId = req.vaultId!;
  const name = sanitizeFolderName(req.body?.name);
  if (!name) {
    res.status(400).json({ error: 'Folder name must be 1 to 80 characters.' });
    return;
  }

  const duplicate = db
    .prepare('SELECT id FROM folders WHERE vault_id = ? AND LOWER(name) = LOWER(?)')
    .get(vaultId, name);
  if (duplicate) {
    res.status(409).json({ error: `A folder named "${name}" already exists.` });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare('INSERT INTO folders (id, vault_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
    id,
    vaultId,
    name,
    now,
    now
  );

  res.status(201).json({
    id,
    name,
    fileCount: 0,
    sizeBytes: 0,
    createdAt: now,
    updatedAt: now,
  });
});

app.patch('/api/folders/:folderId', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  const vaultId = req.vaultId!;
  const { folderId } = req.params;
  if (!isValidEntityId(folderId)) {
    res.status(400).json({ error: 'Invalid folder identifier.' });
    return;
  }

  const name = sanitizeFolderName(req.body?.name);
  if (!name) {
    res.status(400).json({ error: 'Folder name must be 1 to 80 characters.' });
    return;
  }

  const folder = db
    .prepare('SELECT id FROM folders WHERE id = ? AND vault_id = ?')
    .get(folderId, vaultId);
  if (!folder) {
    res.status(404).json({ error: 'Folder not found.' });
    return;
  }

  const duplicate = db
    .prepare('SELECT id FROM folders WHERE vault_id = ? AND LOWER(name) = LOWER(?) AND id != ?')
    .get(vaultId, name, folderId);
  if (duplicate) {
    res.status(409).json({ error: `A folder named "${name}" already exists.` });
    return;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE folders SET name = ?, updated_at = ? WHERE id = ? AND vault_id = ?').run(
    name,
    now,
    folderId,
    vaultId
  );

  res.json({ id: folderId, name, updatedAt: now });
});

app.delete('/api/folders/:folderId', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  const vaultId = req.vaultId!;
  const { folderId } = req.params;
  if (!isValidEntityId(folderId)) {
    res.status(400).json({ error: 'Invalid folder identifier.' });
    return;
  }

  const folder = db
    .prepare('SELECT id FROM folders WHERE id = ? AND vault_id = ?')
    .get(folderId, vaultId);
  if (!folder) {
    res.status(404).json({ error: 'Folder not found.' });
    return;
  }

  const mode = req.query.mode === 'delete_files' ? 'delete_files' : 'move_to_root';

  if (mode === 'delete_files') {
    const folderFiles = db
      .prepare('SELECT id, storage_key FROM files WHERE vault_id = ? AND folder_id = ?')
      .all(vaultId, folderId) as unknown as Array<{ id: string; storage_key: string }>;

    for (const file of folderFiles) {
      const blobPath = resolveBlobPath(file.storage_key);
      if (blobPath && fs.existsSync(blobPath)) {
        fs.unlinkSync(blobPath);
      }
    }
    db.prepare('DELETE FROM files WHERE vault_id = ? AND folder_id = ?').run(vaultId, folderId);
  } else {
    db.prepare('UPDATE files SET folder_id = NULL, updated_at = ? WHERE vault_id = ? AND folder_id = ?').run(
      new Date().toISOString(),
      vaultId,
      folderId
    );
  }

  db.prepare('DELETE FROM folders WHERE id = ? AND vault_id = ?').run(folderId, vaultId);
  res.json({ success: true, mode });
});

// --- File Routes ---

app.post('/api/files/upload', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  upload.array('files', 20)(req, res, (err: unknown) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ error: 'Each file must be 50 MB or smaller.' });
          return;
        }
        if (err.code === 'LIMIT_FILE_COUNT') {
          res.status(400).json({ error: 'Maximum 20 files per upload batch.' });
          return;
        }
      }
      res.status(400).json({ error: 'Upload validation failed.' });
      return;
    }

    const vaultId = req.vaultId!;
    const uploadedFiles = (req.files as Express.Multer.File[]) ?? [];
    if (uploadedFiles.length === 0) {
      res.status(400).json({ error: 'No files selected for upload.' });
      return;
    }

    const cleanupTmp = () => {
      for (const f of uploadedFiles) {
        if (f.path && fs.existsSync(f.path)) {
          fs.unlinkSync(f.path);
        }
      }
    };

    const rawFolderId = typeof req.body?.folderId === 'string' && req.body.folderId.trim() !== '' ? req.body.folderId.trim() : null;
    if (rawFolderId !== null) {
      if (!isValidEntityId(rawFolderId)) {
        cleanupTmp();
        res.status(400).json({ error: 'Invalid destination folder.' });
        return;
      }
      const folderExists = db
        .prepare('SELECT id FROM folders WHERE id = ? AND vault_id = ?')
        .get(rawFolderId, vaultId);
      if (!folderExists) {
        cleanupTmp();
        res.status(404).json({ error: 'Destination folder not found in your vault.' });
        return;
      }
    }

    // Check vault storage quota
    const usageRow = db
      .prepare('SELECT COALESCE(SUM(size_bytes), 0) AS total FROM files WHERE vault_id = ?')
      .get(vaultId) as { total: number };
    const batchBytes = uploadedFiles.reduce((sum, f) => sum + f.size, 0);
    if (usageRow.total + batchBytes > MAX_VAULT_QUOTA_BYTES) {
      cleanupTmp();
      res.status(413).json({ error: 'Vault storage limit (500 MB) exceeded.' });
      return;
    }

    const isHidden = req.body?.hidden === '1' || req.body?.hidden === 'true';
    const hiddenFlag = isHidden ? 1 : 0;

    const insertStmt = db.prepare(
      `INSERT INTO files (id, vault_id, folder_id, original_name, mime_type, category, size_bytes, storage_key, is_hidden, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const createdFiles: ReturnType<typeof serializeFile>[] = [];

    for (const file of uploadedFiles) {
      const id = crypto.randomUUID();
      const storageKey = crypto.randomUUID();
      const destPath = resolveBlobPath(storageKey);
      if (!destPath) {
        cleanupTmp();
        res.status(500).json({ error: 'Failed to allocate secure storage path.' });
        return;
      }

      // Move file safely from tmp into confined blobs directory
      fs.renameSync(file.path, destPath);

      const safeName = sanitizeFileName(file.originalname);
      const mimeType = file.mimetype || 'application/octet-stream';
      const category = classifyFile(mimeType, safeName);
      const now = new Date().toISOString();

      insertStmt.run(id, vaultId, rawFolderId, safeName, mimeType, category, file.size, storageKey, hiddenFlag, now, now);

      createdFiles.push(
        serializeFile({
          id,
          vault_id: vaultId,
          folder_id: rawFolderId,
          original_name: safeName,
          mime_type: mimeType,
          category,
          size_bytes: file.size,
          storage_key: storageKey,
          is_hidden: hiddenFlag,
          created_at: now,
          updated_at: now,
        })
      );
    }

    res.status(201).json({ files: createdFiles });
  });
});

app.patch('/api/files/:fileId', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  const vaultId = req.vaultId!;
  const { fileId } = req.params;
  if (!isValidEntityId(fileId)) {
    res.status(400).json({ error: 'Invalid file identifier.' });
    return;
  }

  const existing = db
    .prepare('SELECT * FROM files WHERE id = ? AND vault_id = ?')
    .get(fileId, vaultId) as unknown as FileRecord | undefined;
  if (!existing) {
    res.status(404).json({ error: 'File not found in your vault.' });
    return;
  }

  let nextName = existing.original_name;
  let nextCategory = existing.category;
  if (typeof req.body?.name === 'string') {
    const cleaned = sanitizeFileName(req.body.name);
    if (!cleaned) {
      res.status(400).json({ error: 'Invalid file name.' });
      return;
    }
    nextName = cleaned;
    nextCategory = classifyFile(existing.mime_type, nextName);
  }

  let nextFolderId = existing.folder_id;
  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'folderId')) {
    const rawFolderId = req.body.folderId;
    if (rawFolderId === null || rawFolderId === '') {
      nextFolderId = null;
    } else if (isValidEntityId(rawFolderId)) {
      const folderExists = db
        .prepare('SELECT id FROM folders WHERE id = ? AND vault_id = ?')
        .get(rawFolderId, vaultId);
      if (!folderExists) {
        res.status(404).json({ error: 'Target folder not found.' });
        return;
      }
      nextFolderId = rawFolderId;
    } else {
      res.status(400).json({ error: 'Invalid target folder.' });
      return;
    }
  }

  let nextHidden = existing.is_hidden ? 1 : 0;
  if (typeof req.body?.isHidden === 'boolean') {
    nextHidden = req.body.isHidden ? 1 : 0;
  }

  const now = new Date().toISOString();
  db.prepare(
    'UPDATE files SET original_name = ?, category = ?, folder_id = ?, is_hidden = ?, updated_at = ? WHERE id = ? AND vault_id = ?'
  ).run(nextName, nextCategory, nextFolderId, nextHidden, now, fileId, vaultId);

  res.json(
    serializeFile({
      ...existing,
      original_name: nextName,
      category: nextCategory,
      folder_id: nextFolderId,
      is_hidden: nextHidden,
      updated_at: now,
    })
  );
});

app.delete('/api/files/:fileId', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  const vaultId = req.vaultId!;
  const { fileId } = req.params;
  if (!isValidEntityId(fileId)) {
    res.status(400).json({ error: 'Invalid file identifier.' });
    return;
  }

  const existing = db
    .prepare('SELECT id, storage_key FROM files WHERE id = ? AND vault_id = ?')
    .get(fileId, vaultId) as { id: string; storage_key: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'File not found in your vault.' });
    return;
  }

  const blobPath = resolveBlobPath(existing.storage_key);
  if (blobPath && fs.existsSync(blobPath)) {
    fs.unlinkSync(blobPath);
  }

  db.prepare('DELETE FROM files WHERE id = ? AND vault_id = ?').run(fileId, vaultId);
  res.json({ success: true });
});

// Private authenticated file content stream (supports preview, download, and HTTP Range)
app.get('/api/files/:fileId/content', requireVaultAuth, (req: AuthenticatedRequest, res: Response) => {
  const vaultId = req.vaultId!;
  const { fileId } = req.params;
  if (!isValidEntityId(fileId)) {
    res.status(400).json({ error: 'Invalid file identifier.' });
    return;
  }

  const file = db
    .prepare('SELECT * FROM files WHERE id = ? AND vault_id = ?')
    .get(fileId, vaultId) as unknown as FileRecord | undefined;
  if (!file) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }

  const blobPath = resolveBlobPath(file.storage_key);
  if (!blobPath || !fs.existsSync(blobPath)) {
    res.status(404).json({ error: 'File blob missing from storage.' });
    return;
  }

  const isDownload = req.query.download === '1';
  const stat = fs.statSync(blobPath);
  const { previewable, safeMime } = inferSafePreviewMime(file.mime_type, file.original_name);

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const encodedName = encodeURIComponent(file.original_name).replace(/['()]/g, escape).replace(/\*/g, '%2A');
  const asciiName = file.original_name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');

  if (isDownload || !previewable) {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`);
    res.setHeader('Content-Length', String(stat.size));
    fs.createReadStream(blobPath).pipe(res);
    return;
  }

  res.setHeader('Content-Type', safeMime);
  res.setHeader('Content-Disposition', `inline; filename="${asciiName}"; filename*=UTF-8''${encodedName}`);

  const rangeHeader = req.headers.range;
  if (rangeHeader && (safeMime.startsWith('audio/') || safeMime.startsWith('video/'))) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (start <= end && start < stat.size) {
        res.status(206);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(blobPath, { start, end }).pipe(res);
        return;
      }
    }
  }

  res.setHeader('Content-Length', String(stat.size));
  fs.createReadStream(blobPath).pipe(res);
});

// Health endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

async function startServer() {
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MY VAULT server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MY VAULT server:', err);
  process.exit(1);
});
