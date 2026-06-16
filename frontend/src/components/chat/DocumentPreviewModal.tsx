import { X, FileText, ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { documentsApi } from '../../api/documents.ts';

interface DocMeta {
  id: string;
  original_name: string;
  mime_type: string;
  size: number;
}

interface Props {
  docId: string;
  onClose: () => void;
}

function useToken() {
  return localStorage.getItem('token') ?? '';
}

function isDocx(mime: string) {
  return (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/msword'
  );
}

function previewStrategy(mime: string): 'pdf' | 'docx' | 'image' | 'html' | 'text' {
  if (mime === 'application/pdf') return 'pdf';
  if (isDocx(mime)) return 'docx';
  if (mime.startsWith('image/')) return 'image';
  if (
    mime === 'text/csv' ||
    mime === 'application/csv' ||
    mime === 'text/markdown' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.ms-excel'
  ) return 'html';
  return 'text';
}

export function DocumentPreviewModal({ docId, onClose }: Props) {
  const [meta, setMeta] = useState<DocMeta | null>(null);
  const token = useToken();

  useEffect(() => {
    documentsApi.get(docId).then((r) =>
      setMeta({
        id: r.data.id,
        original_name: r.data.original_name,
        mime_type: r.data.mime_type,
        size: r.data.size,
      })
    );
  }, [docId]);

  const strategy = meta ? previewStrategy(meta.mime_type) : null;

  const openInTab = () => {
    fetch(`/api/documents/${docId}/raw`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.blob())
      .then((blob) => {
        const u = URL.createObjectURL(blob);
        window.open(u, '_blank');
      });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
      onClick={onClose}
    >
      <div
        className="bg-gray-900 rounded-2xl shadow-2xl w-full max-w-4xl h-[85vh] flex flex-col border border-gray-700"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-800 flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-5 h-5 text-indigo-400 flex-shrink-0" />
            <span className="text-white font-medium truncate">
              {meta?.original_name ?? '...'}
            </span>
            {meta && (
              <span className="text-gray-500 text-xs flex-shrink-0">
                {(meta.size / 1024).toFixed(1)} KB · {meta.mime_type.split('/').pop()?.toUpperCase()}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 ml-3 flex-shrink-0">
            <button
              onClick={openInTab}
              title="Open in new tab"
              className="text-gray-400 hover:text-white transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
            </button>
            <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Preview */}
        <div className="flex-1 overflow-hidden rounded-b-2xl">
          {!meta ? (
            <div className="flex items-center justify-center h-full text-gray-500 text-sm">
              Loading...
            </div>
          ) : strategy === 'docx' ? (
            <DocxPreview docId={docId} token={token} />
          ) : strategy === 'image' ? (
            <ImagePreview docId={docId} token={token} originalName={meta.original_name} />
          ) : (
            <IframePreview
              url={
                strategy === 'pdf'
                  ? `/api/documents/${docId}/raw`
                  : `/api/documents/${docId}/view`
              }
              token={token}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function ImagePreview({ docId, token, originalName }: { docId: string; token: string; originalName: string }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let objectUrl: string;
    fetch(`/api/documents/${docId}/raw`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return r.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch((e) => setError(e.message));
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [docId, token]);

  if (error) return (
    <div className="flex items-center justify-center h-full text-red-400 text-sm">{error}</div>
  );
  if (!blobUrl) return (
    <div className="flex items-center justify-center h-full text-gray-500 text-sm">Loading…</div>
  );

  return (
    <div className="flex items-center justify-center h-full p-6 bg-gray-950 overflow-auto">
      <img
        src={blobUrl}
        alt={originalName}
        className="max-w-full max-h-full object-contain rounded-lg shadow-lg"
      />
    </div>
  );
}

function DocxPreview({ docId, token }: { docId: string; token: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/documents/${docId}/raw`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return r.arrayBuffer();
      })
      .then((buf) => {
        if (!containerRef.current) return;
        return renderAsync(buf, containerRef.current, undefined, {
          inWrapper: false,
          ignoreWidth: false,
          ignoreHeight: false,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          useBase64URL: true,
        });
      })
      .then(() => setLoading(false))
      .catch((e) => { setError(e.message); setLoading(false); });
  }, [docId, token]);

  if (error) return (
    <div className="flex items-center justify-center h-full text-red-400 text-sm">{error}</div>
  );

  return (
    <div className="relative w-full h-full overflow-auto bg-white">
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-900 text-gray-500 text-sm z-10">
          Loading preview...
        </div>
      )}
      <div ref={containerRef} className="docx-container p-6" style={{ color: '#1a1a1a', minHeight: '100%' }} />
    </div>
  );
}

function IframePreview({ url, token }: { url: string; token: string }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let objectUrl: string;
    fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return r.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch((e) => setError(e.message));
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url, token]);

  if (error) return (
    <div className="flex items-center justify-center h-full text-red-400 text-sm">{error}</div>
  );
  if (!blobUrl) return (
    <div className="flex items-center justify-center h-full text-gray-500 text-sm">Loading preview...</div>
  );

  return (
    <iframe src={blobUrl} className="w-full h-full border-0 rounded-b-2xl" title="Document preview" />
  );
}
