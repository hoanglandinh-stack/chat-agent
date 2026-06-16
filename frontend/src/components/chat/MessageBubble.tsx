import { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Eye, Download } from 'lucide-react';
import { Message } from '../../api/chat.ts';
import { documentsApi } from '../../api/documents.ts';
import { DocumentPreviewModal } from './DocumentPreviewModal.tsx';

interface Props {
  message: Message;
}

interface DocMeta {
  id: string;
  original_name: string;
  mime_type: string;
  size: number;
}

function fileTypeStyle(mime: string): { bg: string; text: string; label: string } {
  if (mime === 'application/pdf')
    return { bg: 'bg-red-900/50 border-red-700/50', text: 'text-red-300', label: 'PDF' };
  if (mime.includes('word') || mime.includes('msword'))
    return { bg: 'bg-blue-900/50 border-blue-700/50', text: 'text-blue-300', label: 'DOCX' };
  if (mime.includes('spreadsheet') || mime.includes('ms-excel'))
    return { bg: 'bg-green-900/50 border-green-700/50', text: 'text-green-300', label: 'XLSX' };
  if (mime === 'text/csv' || mime === 'application/csv')
    return { bg: 'bg-emerald-900/50 border-emerald-700/50', text: 'text-emerald-300', label: 'CSV' };
  if (mime === 'text/markdown')
    return { bg: 'bg-purple-900/50 border-purple-700/50', text: 'text-purple-300', label: 'MD' };
  if (mime.startsWith('image/'))
    return { bg: 'bg-pink-900/50 border-pink-700/50', text: 'text-pink-300', label: 'IMG' };
  return { bg: 'bg-gray-800/80 border-gray-700/50', text: 'text-gray-300', label: 'TXT' };
}

function FileIcon({ mime, style }: { mime: string; style: ReturnType<typeof fileTypeStyle> }) {
  return (
    <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${style.bg} border`}>
      <span className={`text-[10px] font-bold tracking-wide ${style.text}`}>{style.label}</span>
    </div>
  );
}

function DocChip({ docId, onClick }: { docId: string; onClick: () => void }) {
  const [meta, setMeta] = useState<DocMeta | null>(null);
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const token = localStorage.getItem('token') ?? '';

  useEffect(() => {
    documentsApi.get(docId).then((r) => {
      const m = {
        id: r.data.id,
        original_name: r.data.original_name,
        mime_type: r.data.mime_type,
        size: r.data.size,
      };
      setMeta(m);
      if (m.mime_type.startsWith('image/')) {
        let objectUrl: string;
        fetch(`/api/documents/${docId}/raw`, { headers: { Authorization: `Bearer ${token}` } })
          .then((res) => res.blob())
          .then((blob) => { objectUrl = URL.createObjectURL(blob); setImgUrl(objectUrl); })
          .catch(() => {});
        return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
      }
    }).catch(() => {});
  }, [docId, token]);

  const style = meta ? fileTypeStyle(meta.mime_type) : fileTypeStyle('');
  const name = meta?.original_name ?? '...';
  const sizeKb = meta ? (meta.size / 1024).toFixed(1) + ' KB' : '';
  const isImage = meta?.mime_type.startsWith('image/');

  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-opacity hover:opacity-80 text-left ${style.bg}`}
      style={{ maxWidth: 200 }}
    >
      {isImage && imgUrl ? (
        <img src={imgUrl} alt={name} className="w-10 h-10 rounded-lg object-cover flex-shrink-0" />
      ) : (
        <FileIcon mime={meta?.mime_type ?? ''} style={style} />
      )}
      <div className="min-w-0">
        <p className={`text-xs font-medium truncate ${style.text}`}>{name}</p>
        {sizeKb && <p className="text-[10px] text-gray-500 mt-0.5">{isImage ? 'Image' : style.label} · {sizeKb}</p>}
      </div>
    </button>
  );
}

// Tải file do backend sinh ra (document) về máy.
async function downloadDoc(docId: string, name: string) {
  const token = localStorage.getItem('token') ?? '';
  const res = await fetch(`/api/documents/${docId}/raw`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

// Chip cho file kết quả mà BACKEND đã tạo và lưu — bấm "Xem" để xem trước, "Tải" để tải về.
function GeneratedFileChip({ docId, onPreview }: { docId: string; onPreview: () => void }) {
  const [meta, setMeta] = useState<DocMeta | null>(null);

  useEffect(() => {
    documentsApi
      .get(docId)
      .then((r) =>
        setMeta({
          id: r.data.id,
          original_name: r.data.original_name,
          mime_type: r.data.mime_type,
          size: r.data.size,
        })
      )
      .catch(() => {});
  }, [docId]);

  const style = meta ? fileTypeStyle(meta.mime_type) : fileTypeStyle('');
  const name = meta?.original_name ?? '...';
  const sizeKb = meta ? (meta.size / 1024).toFixed(1) + ' KB' : '';

  return (
    <div className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border ${style.bg}`}>
      <FileIcon mime={meta?.mime_type ?? ''} style={style} />
      <div className="min-w-0">
        <p className={`text-xs font-medium truncate ${style.text}`} style={{ maxWidth: 160 }}>{name}</p>
        {sizeKb && <p className="text-[10px] text-gray-500 mt-0.5">{style.label} · {sizeKb}</p>}
      </div>
      <div className="flex items-center gap-1 ml-1">
        <button
          onClick={onPreview}
          title="Xem trước"
          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-gray-700/60 hover:bg-gray-700 text-gray-200 text-[11px] font-medium transition-colors"
        >
          <Eye className="w-3.5 h-3.5" />
          Xem
        </button>
        <button
          onClick={() => meta && downloadDoc(meta.id, meta.original_name)}
          title="Tải về"
          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-700/40 hover:bg-emerald-700/60 text-emerald-200 text-[11px] font-medium transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Tải
        </button>
      </div>
    </div>
  );
}

export function MessageBubble({ message }: Props) {
  const isUser = message.role === 'user';
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  // File kết quả do backend tạo, đính vào tin nhắn assistant.
  const generatedDocIds = !isUser ? message.document_ids ?? [] : [];

  return (
    <>
      <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} mb-4`}>
        {/* File thumbnails above bubble */}
        {isUser && message.document_ids && message.document_ids.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-2 max-w-[80%] justify-end">
            {message.document_ids.map((id) => (
              <DocChip key={id} docId={id} onClick={() => setPreviewDocId(id)} />
            ))}
          </div>
        )}

        <div
          className={`max-w-[80%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${
            isUser
              ? 'bg-indigo-600 text-white rounded-br-sm'
              : 'bg-gray-800 text-gray-100 rounded-bl-sm'
          }`}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                code({ className, children, ...props }) {
                  const match = /language-(\w+)/.exec(className || '');
                  return match ? (
                    <pre className="bg-gray-900 rounded p-3 overflow-x-auto my-2">
                      <code className={className} {...props}>
                        {children}
                      </code>
                    </pre>
                  ) : (
                    <code className="bg-gray-700 px-1 rounded text-xs" {...props}>
                      {children}
                    </code>
                  );
                },
                p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                ul: ({ children }) => <ul className="list-disc pl-4 mb-2">{children}</ul>,
                ol: ({ children }) => <ol className="list-decimal pl-4 mb-2">{children}</ol>,
              }}
            >
              {message.content}
            </ReactMarkdown>
          )}
        </div>

        {generatedDocIds.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {generatedDocIds.map((docId) => (
              <GeneratedFileChip key={docId} docId={docId} onPreview={() => setPreviewDocId(docId)} />
            ))}
          </div>
        )}
      </div>

      {previewDocId && (
        <DocumentPreviewModal docId={previewDocId} onClose={() => setPreviewDocId(null)} />
      )}
    </>
  );
}
