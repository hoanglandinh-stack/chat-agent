import { create } from 'zustand';
import { Chat, Message } from '../api/chat.ts';

interface ChatState {
  chats: Chat[];
  currentChatId: string | null;
  messages: Message[];
  streamingContent: string;
  isStreaming: boolean;
  setChats: (chats: Chat[]) => void;
  addChat: (chat: Chat) => void;
  updateChatTitle: (id: string, title: string) => void;
  removeChat: (id: string) => void;
  setCurrentChat: (id: string | null) => void;
  setMessages: (messages: Message[]) => void;
  addMessage: (message: Message) => void;
  setStreamingContent: (content: string) => void;
  appendStreamingContent: (delta: string) => void;
  setIsStreaming: (v: boolean) => void;
  finalizeStream: (opts?: { content?: string; documentIds?: string[] }) => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  chats: [],
  currentChatId: null,
  messages: [],
  streamingContent: '',
  isStreaming: false,

  setChats: (chats) => set({ chats }),
  addChat: (chat) => set((s) => ({ chats: [chat, ...s.chats] })),
  updateChatTitle: (id, title) =>
    set((s) => ({ chats: s.chats.map((c) => (c.id === id ? { ...c, title } : c)) })),
  removeChat: (id) => set((s) => ({ chats: s.chats.filter((c) => c.id !== id) })),
  setCurrentChat: (id) => set({ currentChatId: id }),
  setMessages: (messages) => set({ messages }),
  addMessage: (message) => set((s) => ({ messages: [...s.messages, message] })),
  setStreamingContent: (content) => set({ streamingContent: content }),
  appendStreamingContent: (delta) =>
    set((s) => ({ streamingContent: s.streamingContent + delta })),
  setIsStreaming: (v) => set({ isStreaming: v }),
  finalizeStream: (opts) => {
    const { streamingContent, currentChatId } = get();
    const content = opts?.content ?? streamingContent;
    if (content && currentChatId) {
      const msg: Message = {
        id: crypto.randomUUID(),
        chat_id: currentChatId,
        role: 'assistant',
        content,
        document_ids: opts?.documentIds,
        created_at: Date.now(),
      };
      set((s) => ({
        messages: [...s.messages, msg],
        streamingContent: '',
        isStreaming: false,
      }));
    } else {
      set({ streamingContent: '', isStreaming: false });
    }
  },
}));
