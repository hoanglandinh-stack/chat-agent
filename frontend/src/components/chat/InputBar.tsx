import { Send, Plus, X, Loader2 } from 'lucide-react';
import { useRef, useState, KeyboardEvent } from 'react';
import { documentsApi } from '../../api/documents.ts';

interface AttachedDoc {
  id: string;
  name: string;
  mime: string;
  size: number;
  localUrl?: string; // blob URL for image thumbnail preview
}

interface Props {
  onSend: (content: string, documentIds?: string[]) => void;
  disabled?: boolean;
}

function fileTypeStyle(mime: string): { bg: string; text: string; label: string } {
  if (mime === 'application/pdf')
    return { bg: 'bg-red-600', text: 'text-white', label: 'PDF' };
  if (mime.includes('word') || mime.includes('msword'))
    return { bg: 'bg-blue-600', text: 'text-white', label: 'DOCX' };
  if (mime.includes('spreadsheet') || mime.includes('ms-excel'))
    return { bg: 'bg-green-600', text: 'text-white', label: 'XLSX' };
  if (mime === 'text/csv' || mime === 'application/csv')
    return { bg: 'bg-emerald-600', text: 'text-white', label: 'CSV' };
  if (mime === 'text/markdown')
    return { bg: 'bg-purple-600', text: 'text-white', label: 'MD' };
  if (mime.startsWith('image/'))
    return { bg: 'bg-pink-600', text: 'text-white', label: 'IMG' };
  return { bg: 'bg-gray-600', text: 'text-white', label: 'TXT' };
}

function FileCard({ doc, onRemove }: { doc: AttachedDoc; onRemove: () => void }) {
  const style = fileTypeStyle(doc.mime);
  const isImage = doc.mime.startsWith('image/');

  return (
    <div className="relative flex-shrink-0" style={{ maxWidth: 160 }}>
      <div className="flex items-center gap-2 bg-gray-700 rounded-xl p-2 pr-3">
        {/* Thumbnail or icon */}
        {isImage && doc.localUrl ? (
          <img
            src={doc.localUrl}
            alt={doc.name}
            className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
          />
        ) : (
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${style.bg}`}>
            <span className={`text-[10px] font-bold tracking-wider ${style.text}`}>{style.label}</span>
          </div>
        )}
        {/* Name + type */}
        <div className="min-w-0 flex-1">
          <p className="text-xs text-white font-medium truncate leading-tight">{doc.name}</p>
          <p className="text-[11px] text-gray-400 mt-0.5">{isImage ? 'Image' : 'File'}</p>
        </div>
      </div>
      <button
        onClick={onRemove}
        className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-gray-500 hover:bg-gray-400 rounded-full flex items-center justify-center transition-colors"
      >
        <X className="w-3 h-3 text-white" />
      </button>
    </div>
  );
}

export function InputBar({ onSend, disabled }: Props) {
  const [text, setText] = useState('');
  const [attached, setAttached] = useState<AttachedDoc[]>([]);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploadError('');
    setUploadingCount((n) => n + files.length);

    await Promise.allSettled(
      files.map(async (file) => {
        const localUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
        try {
          const res = await documentsApi.upload(file);
          setAttached((prev) => [
            ...prev,
            { id: res.data.id, name: res.data.original_name, mime: res.data.mime_type, size: res.data.size, localUrl },
          ]);
          setText((prev) => prev || 'Sử dụng Transaction Pending Monitor skill để xử lý file sau');
        } catch {
          if (localUrl) URL.revokeObjectURL(localUrl);
          setUploadError('Upload failed');
        } finally {
          setUploadingCount((n) => n - 1);
        }
      })
    );

    if (fileRef.current) fileRef.current.value = '';
  };

  const removeAttached = (id: string) => {
    setAttached((prev) => {
      const doc = prev.find((d) => d.id === id);
      if (doc?.localUrl) URL.revokeObjectURL(doc.localUrl);
      return prev.filter((d) => d.id !== id);
    });
  };

  const handleSend = () => {
    if (!text.trim() || disabled) return;
    // Revoke local URLs on send (no longer needed)
    attached.forEach((d) => { if (d.localUrl) URL.revokeObjectURL(d.localUrl); });
    onSend(text.trim(), attached.length > 0 ? attached.map((d) => d.id) : undefined);
    setText('');
    setAttached([]);
  };

  const handleKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const uploading = uploadingCount > 0;
  const hasFiles = attached.length > 0 || uploading;

  return (
    <div className="px-4 pb-4 pt-2 bg-gray-950">
      {uploadError && <p className="text-red-400 text-xs mb-1 px-1">{uploadError}</p>}

      <div className="flex items-end gap-3">
        {/* + button */}
        <button
          onClick={() => fileRef.current?.click()}
          disabled={uploading || disabled}
          className="w-9 h-9 flex-shrink-0 rounded-full bg-gray-700 hover:bg-gray-600 flex items-center justify-center transition-colors disabled:opacity-40 mb-0.5"
          title="Attach files"
        >
          <Plus className="w-5 h-5 text-white" />
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".pdf,.docx,.doc,.txt,.csv,.md,.xlsx,.xls,.jpg,.jpeg,.png,.gif,.webp,.svg,.bmp"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Main input box */}
        <div className="flex-1 bg-gray-800 rounded-2xl overflow-hidden border border-gray-700">
          {hasFiles && (
            <div className="flex gap-2 p-2 pb-0 flex-wrap">
              {attached.map((doc) => (
                <FileCard key={doc.id} doc={doc} onRemove={() => removeAttached(doc.id)} />
              ))}
              {uploading && (
                <div className="flex items-center gap-2 bg-gray-700 rounded-xl px-3 py-2 flex-shrink-0">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                  <span className="text-xs text-gray-400">
                    Uploading{uploadingCount > 1 ? ` (${uploadingCount})` : ''}…
                  </span>
                </div>
              )}
            </div>
          )}

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKey}
            placeholder="Message…"
            rows={1}
            className="w-full bg-transparent text-gray-100 placeholder-gray-500 px-4 py-3 text-sm resize-none outline-none max-h-40 overflow-y-auto"
            style={{ fieldSizing: 'content' } as React.CSSProperties}
            disabled={disabled}
          />
        </div>

        {/* Send button */}
        <button
          onClick={handleSend}
          disabled={!text.trim() || disabled}
          className="w-9 h-9 flex-shrink-0 rounded-full bg-white hover:bg-gray-200 disabled:bg-gray-700 disabled:opacity-40 flex items-center justify-center transition-colors mb-0.5"
        >
          <Send className="w-4 h-4 text-gray-900" />
        </button>
      </div>
    </div>
  );
}
