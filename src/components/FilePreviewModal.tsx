import { useEffect, useState } from 'react';
import { Download, FileText, Loader2, Music, X } from 'lucide-react';
import {
  fetchPrivateFileBlob,
  formatBytes,
  formatCategoryLabel,
  formatUploadDate,
} from '../lib/vaultApi';
import type { VaultFile } from '../types/vault';

interface FilePreviewModalProps {
  file: VaultFile | null;
  token: string;
  onClose: () => void;
  onDownload: (file: VaultFile) => void;
}

export function FilePreviewModal({ file, token, onClose, onDownload }: FilePreviewModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [resolvedMime, setResolvedMime] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setObjectUrl(null);
      setTextContent(null);
      setError(null);
      return;
    }

    let revoked = false;
    let createdUrl: string | null = null;

    async function loadPreview() {
      if (!file) return;
      if (!file.previewable) {
        setObjectUrl(null);
        setTextContent(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      setTextContent(null);
      setObjectUrl(null);

      try {
        const { blob, contentType } = await fetchPrivateFileBlob(token, file.id, false);
        if (revoked) return;
        setResolvedMime(contentType);

        if (contentType.startsWith('text/')) {
          const text = await blob.text();
          if (!revoked) {
            setTextContent(text.slice(0, 200_000));
          }
        } else {
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
        }
      } catch (err) {
        if (!revoked) {
          setError(err instanceof Error ? err.message : 'Unable to load preview.');
        }
      } finally {
        if (!revoked) {
          setLoading(false);
        }
      }
    }

    void loadPreview();

    return () => {
      revoked = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [file, token]);

  if (!file) return null;

  const isImage = resolvedMime.startsWith('image/') || file.category === 'image';
  const isAudio = resolvedMime.startsWith('audio/') || file.category === 'audio';
  const isVideo = resolvedMime.startsWith('video/') || file.category === 'video';
  const isPdf = resolvedMime === 'application/pdf' || file.category === 'pdf';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030712]/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-file-title"
    >
      <div className="glass-panel rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 id="preview-file-title" className="font-display text-base font-semibold text-white truncate">
              {file.name}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400 flex items-center gap-2 tabular-nums">
              <span>{formatCategoryLabel(file.category)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(file.sizeBytes)}</span>
              <span aria-hidden="true">·</span>
              <span>Uploaded {formatUploadDate(file.createdAt)}</span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDownload(file)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-6 bg-[#050914] flex items-center justify-center min-h-[320px]">
          {loading && (
            <div className="flex flex-col items-center gap-3 text-slate-300">
              <Loader2 className="w-7 h-7 text-blue-400 animate-spin" />
              <span className="text-sm">Decrypting private preview...</span>
            </div>
          )}

          {!loading && error && (
            <div className="text-center max-w-md space-y-3">
              <p className="text-sm text-red-300">{error}</p>
              <button
                type="button"
                onClick={() => onDownload(file)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white cursor-pointer"
              >
                Download file instead
              </button>
            </div>
          )}

          {!loading && !error && !file.previewable && (
            <div className="text-center max-w-md space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-800/80 border border-slate-700/70 flex items-center justify-center text-slate-300">
                <FileText className="w-7 h-7" />
              </div>
              <div>
                <p className="text-sm font-medium text-white">
                  Inline preview is not available for this file format
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Download the file safely to open it on your device.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onDownload(file)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download {file.name}</span>
              </button>
            </div>
          )}

          {!loading && !error && file.previewable && textContent !== null && (
            <pre className="w-full h-full max-h-[65vh] overflow-auto p-5 rounded-xl bg-[#091024] border border-slate-800 font-mono text-xs text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
              {textContent}
            </pre>
          )}

          {!loading && !error && objectUrl && isImage && (
            <img
              src={objectUrl}
              alt={file.name}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[68vh] object-contain rounded-xl border border-slate-800/70"
            />
          )}

          {!loading && !error && objectUrl && isAudio && (
            <div className="w-full max-w-lg glass-surface rounded-2xl p-6 space-y-5 text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                <Music className="w-7 h-7" />
              </div>
              <p className="text-sm font-medium text-white truncate">{file.name}</p>
              <audio src={objectUrl} controls autoPlay className="w-full" />
            </div>
          )}

          {!loading && !error && objectUrl && isVideo && (
            <video
              src={objectUrl}
              controls
              className="max-w-full max-h-[68vh] rounded-xl border border-slate-800/70 bg-black"
            />
          )}

          {!loading && !error && objectUrl && isPdf && (
            <iframe
              src={objectUrl}
              title={file.name}
              className="w-full h-[68vh] rounded-xl border border-slate-800 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}
