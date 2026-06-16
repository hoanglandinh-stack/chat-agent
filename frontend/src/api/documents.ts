import { api } from './client.ts';

export interface Document {
  id: string;
  original_name: string;
  mime_type: string;
  size: number;
  uploaded_by: string;
  created_at: number;
}

export interface DocumentWithContent extends Document {
  content: string;
}

export const documentsApi = {
  list: () => api.get<Document[]>('/documents'),
  get: (id: string) => api.get<DocumentWithContent>(`/documents/${id}`),
  upload: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post<Document>('/documents/upload', fd);
  },
  delete: (id: string) => api.delete(`/documents/${id}`),
};
