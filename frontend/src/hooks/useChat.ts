import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { chatApi } from '../api/chat.ts';
import { useAuthStore } from '../store/auth.store.ts';
import { useChatStore } from '../store/chat.store.ts';

// Tải file (document do backend sinh) về máy người dùng.
async function autoDownload(docId: string, name: string, token: string | null) {
  try {
    const res = await fetch(`/api/documents/${docId}/raw`, {
      headers: { Authorization: `Bearer ${token ?? ''}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name || 'ket-qua';
    a.click();
    URL.revokeObjectURL(url);
  } catch {
    /* bỏ qua — người dùng vẫn có thể bấm chip Tải thủ công */
  }
}

export function useChat() {
  const navigate = useNavigate();
  const token = useAuthStore((s) => s.token);
  const store = useChatStore();

  const loadChats = useCallback(async () => {
    const res = await chatApi.list();
    store.setChats(res.data);
  }, [store]);

  const createChat = useCallback(async () => {
    const res = await chatApi.create();
    store.addChat(res.data);
    navigate(`/chat/${res.data.id}`);
    return res.data;
  }, [store, navigate]);

  const loadMessages = useCallback(
    async (chatId: string) => {
      const res = await chatApi.get(chatId);
      store.setMessages(res.data.messages);
      store.setCurrentChat(chatId);
    },
    [store]
  );

  const sendMessage = useCallback(
    async (chatId: string, content: string, documentIds?: string[]) => {
      const userMsg = {
        id: crypto.randomUUID(),
        chat_id: chatId,
        role: 'user' as const,
        content,
        document_ids: documentIds,
        created_at: Date.now(),
      };
      store.addMessage(userMsg);
      store.setIsStreaming(true);
      store.setStreamingContent('');

      const res = await fetch(`/api/chats/${chatId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ content, documentIds }),
      });

      if (!res.ok || !res.body) {
        store.setIsStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      // File(s) do backend sinh ra + nội dung "sạch" (đã gỡ khối JSON) — áp dụng khi kết thúc.
      const generatedFiles: { documentId: string; name: string }[] = [];
      let finalContent: string | undefined;

      const finish = () => {
        store.finalizeStream({
          content: finalContent,
          documentIds: generatedFiles.length ? generatedFiles.map((f) => f.documentId) : undefined,
        });
        // Auto-tải khi chỉ có 1 file; nhiều file thì hiện chip để bấm (trình duyệt hay chặn tải hàng loạt).
        if (generatedFiles.length === 1) {
          autoDownload(generatedFiles[0].documentId, generatedFiles[0].name, token);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const part of parts) {
          if (!part.startsWith('data: ')) continue;
          const payload = part.slice(6);
          if (payload === '[DONE]') {
            finish();
            // Refresh chat title if it was auto-set
            const chats = await chatApi.list();
            store.setChats(chats.data);
            return;
          }
          try {
            const data = JSON.parse(payload);
            if (data.error) {
              store.appendStreamingContent(`\n\n⚠️ **Error:** ${data.error}`);
              store.finalizeStream();
              return;
            }
            if (data.file?.documentId) {
              generatedFiles.push({ documentId: data.file.documentId, name: data.file.name });
            }
            if (typeof data.content === 'string') {
              finalContent = data.content;
              store.setStreamingContent(data.content); // thay nội dung đang stream bằng bản đã gỡ JSON
            }
            if (data.delta) store.appendStreamingContent(data.delta);
          } catch { /* ignore parse errors */ }
        }
      }
      finish();
    },
    [token, store]
  );

  const deleteChat = useCallback(
    async (chatId: string) => {
      await chatApi.delete(chatId);
      store.removeChat(chatId);
      if (store.currentChatId === chatId) {
        store.setCurrentChat(null);
        store.setMessages([]);
        navigate('/');
      }
    },
    [store, navigate]
  );

  const renameChat = useCallback(
    async (chatId: string, title: string) => {
      await chatApi.rename(chatId, title);
      store.updateChatTitle(chatId, title);
    },
    [store]
  );

  return { loadChats, createChat, loadMessages, sendMessage, deleteChat, renameChat };
}
