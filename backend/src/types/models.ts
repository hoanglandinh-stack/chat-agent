export interface User {
  id: string;
  email: string;
  username: string;
  password: string;
  role: 'USER' | 'ADMIN';
  created_at: number;
  updated_at: number;
}

export interface Skill {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  enabled: number;
  skill_md: string;
  created_at: number;
  updated_at: number;
}

export interface SkillResource {
  id: string;
  skill_id: string;
  filename: string;
  mime_type: string;
  size: number;
  data: Buffer;
}

export interface Document {
  id: string;
  filename: string;
  original_name: string;
  mime_type: string;
  size: number;
  content: string;
  file_path: string | null;
  uploaded_by: string;
  created_at: number;
}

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
