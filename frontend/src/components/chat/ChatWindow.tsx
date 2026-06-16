import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { chatApi } from '../../api/chat.ts';
import { useChatStore } from '../../store/chat.store.ts';
import { MessageBubble } from './MessageBubble.tsx';
import { StreamingBubble } from './StreamingBubble.tsx';
import { InputBar } from './InputBar.tsx';
import { useChat } from '../../hooks/useChat.ts';

interface Props {
  chatId: string | null;
}

export function ChatWindow({ chatId }: Props) {
  const messages = useChatStore((s) => s.messages);
  const streamingContent = useChatStore((s) => s.streamingContent);
  const isStreaming = useChatStore((s) => s.isStreaming);
  const store = useChatStore();
  const { sendMessage } = useChat();
  const navigate = useNavigate();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  const handleSend = async (content: string, documentIds?: string[]) => {
    if (!chatId) {
      // Lazy creation: create the chat only when the first message is sent
      const res = await chatApi.create();
      const newChat = res.data;
      store.addChat(newChat);
      store.setCurrentChat(newChat.id);
      navigate(`/chat/${newChat.id}`, { replace: true });
      sendMessage(newChat.id, content, documentIds);
      return;
    }
    sendMessage(chatId, content, documentIds);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto p-6">
        {messages.length === 0 && !isStreaming && (
          <div className="flex flex-col items-center justify-center h-full gap-8 px-4 py-8">
            <div className="text-center">
              <h2 className="text-xl font-semibold text-gray-200 mb-1">Xử lý giao dịch Pending</h2>
              <p className="text-sm text-gray-500">Làm theo 3 bước bên dưới để bắt đầu</p>
            </div>

            <div className="grid grid-cols-1 gap-4 w-full max-w-xl">
              {/* Bước 1 */}
              <div className="flex gap-4 bg-gray-800/60 border border-gray-700/50 rounded-2xl p-4">
                <div className="w-9 h-9 flex-shrink-0 rounded-full bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center">
                  <span className="text-indigo-400 font-bold text-sm">1</span>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-200 mb-0.5">Upload file giao dịch</p>
                  <p className="text-xs text-gray-400">
                    Nhấn vào biểu tượng <span className="text-gray-200 font-medium">+</span> và chọn file cần xử lý.{' '}
                    <span className="text-gray-500">Hỗ trợ: .xlsx, .csv</span>
                  </p>
                </div>
              </div>

              {/* Bước 2 */}
              <div className="flex gap-4 bg-gray-800/60 border border-gray-700/50 rounded-2xl p-4">
                <div className="w-9 h-9 flex-shrink-0 rounded-full bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center">
                  <span className="text-indigo-400 font-bold text-sm">2</span>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-200 mb-0.5">Gửi yêu cầu</p>
                  <p className="text-xs text-gray-400 mb-2">Sau khi upload, nhập yêu cầu vào ô chat. Lệnh gợi ý:</p>
                  <code className="block text-xs bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-indigo-300 break-all">
                    Xử lý skill transaction pending, xử lý file sau
                  </code>
                </div>
              </div>

              {/* Bước 3 */}
              <div className="flex gap-4 bg-gray-800/60 border border-gray-700/50 rounded-2xl p-4">
                <div className="w-9 h-9 flex-shrink-0 rounded-full bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center">
                  <span className="text-indigo-400 font-bold text-sm">3</span>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-200 mb-0.5">Nhận kết quả</p>
                  <p className="text-xs text-gray-400">
                    Agent trả về danh sách giao dịch pending kèm các thông tin liên quan. Cho phép tải file về.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} />
        ))}
        {isStreaming && <StreamingBubble content={streamingContent} />}
        <div ref={bottomRef} />
      </div>
      {isStreaming && (
        <div className="flex items-center gap-2 px-6 py-1.5 text-xs text-gray-500 border-t border-gray-800">
          <span className="flex gap-1">
            <span className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
            <span className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
            <span className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
          </span>
          AI is responding...
        </div>
      )}
      <InputBar onSend={handleSend} disabled={isStreaming} />
    </div>
  );
}
