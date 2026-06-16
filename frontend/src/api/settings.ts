import { api } from './client.ts';

export interface Settings {
  base_url: string;
  api_key: string;
  model: string;
  vision_model: string;
  temperature: string;
  system_prompt: string;
}

export const settingsApi = {
  get: () => api.get<Settings>('/admin/settings'),
  update: (data: Partial<Settings>) => api.put<Settings>('/admin/settings', data),
};
