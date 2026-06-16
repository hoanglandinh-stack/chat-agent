import { Upload, Trash2, FileText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Document, documentsApi } from '../../api/documents.ts';

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

export function DocumentsManager() {
  const [docs, setDocs] = useState<Document[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    const res = await documentsApi.list();
    setDocs(res.data);
  };

  useEffect(() => { load(); }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await documentsApi.upload(file);
      await load();
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this document?')) return;
    await documentsApi.delete(id);
    await load();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-white">Documents</h2>
        <label className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm cursor-pointer transition-colors">
          <Upload className="w-4 h-4" />
          {uploading ? 'Uploading...' : 'Upload File'}
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.docx,.txt,.csv,.md"
            className="hidden"
            onChange={handleUpload}
            disabled={uploading}
          />
        </label>
      </div>
      <div className="space-y-2">
        {docs.length === 0 && (
          <p className="text-gray-500 text-sm">No documents uploaded yet.</p>
        )}
        {docs.map((doc) => (
          <div key={doc.id} className="flex items-center justify-between bg-gray-800 rounded-xl px-4 py-3">
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5 text-gray-400 flex-shrink-0" />
              <div>
                <p className="text-white font-medium text-sm">{doc.original_name}</p>
                <p className="text-gray-400 text-xs">{formatSize(doc.size)}</p>
              </div>
            </div>
            <button
              onClick={() => remove(doc.id)}
              className="text-gray-500 hover:text-red-400 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
