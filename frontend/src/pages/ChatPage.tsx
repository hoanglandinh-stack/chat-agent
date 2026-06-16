import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { ChatWindow } from '../components/chat/ChatWindow.tsx';
import { useChat } from '../hooks/useChat.ts';
import { useChatStore } from '../store/chat.store.ts';

export function ChatPage() {
  const { chatId } = useParams<{ chatId: string }>();
  const { loadMessages } = useChat();
  const store = useChatStore();

  useEffect(() => {
    if (chatId) {
      // Skip reload if we just created this chat and are already on it
      if (useChatStore.getState().currentChatId !== chatId) {
        loadMessages(chatId);
      }
    } else {
      store.setMessages([]);
      store.setCurrentChat(null);
    }
  }, [chatId]);

  return <ChatWindow chatId={chatId ?? null} />;
}
