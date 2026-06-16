import { api } from './client.ts';

export interface Chat {
  id: string;
  user_id: string;
  title: string;
  created_at: number;
  updated_at: number;
}

export interface Message {
  id: string;
  chat_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  document_ids?: string[];
  created_at: number;
}

export const chatApi = {
  list: () => api.get<Chat[]>('/chats'),
  create: () => api.post<Chat>('/chats'),
  get: (id: string) => api.get<Chat & { messages: Message[] }>(`/chats/${id}`),
  rename: (id: string, title: string) => api.put<Chat>(`/chats/${id}`, { title }),
  delete: (id: string) => api.delete(`/chats/${id}`),
};
