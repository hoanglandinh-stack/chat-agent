import { api } from './client.ts';

export interface Skill {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  enabled: number;
  created_at: number;
  output_format?: string | null;
  output_filename?: string | null;
}

export const skillsApi = {
  list: () => api.get<Skill[]>('/skills'),
  upload: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post<Skill>('/admin/skills/upload', fd);
  },
  enable: (id: string) => api.post(`/admin/skills/${id}/enable`),
  disable: (id: string) => api.post(`/admin/skills/${id}/disable`),
  delete: (id: string) => api.delete(`/admin/skills/${id}`),
};
