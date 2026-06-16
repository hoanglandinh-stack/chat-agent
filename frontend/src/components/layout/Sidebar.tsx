import { MessageSquare, Plus, Settings, Trash2, Bot, LogOut, Edit2, Check, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store.ts';
import { useChatStore } from '../../store/chat.store.ts';
import { useChat } from '../../hooks/useChat.ts';

export function Sidebar() {
  const { chatId } = useParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const chats = useChatStore((s) => s.chats);
  const { loadChats, deleteChat, renameChat } = useChat();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  useEffect(() => { loadChats(); }, []);

  const handleNew = () => { navigate('/'); };

  const startEdit = (id: string, title: string) => {
    setEditingId(id);
    setEditTitle(title);
  };

  const commitEdit = async (id: string) => {
    if (editTitle.trim()) await renameChat(id, editTitle.trim());
    setEditingId(null);
  };

  const handleLogout = () => { logout(); navigate('/login'); };

  return (
    <div className="w-64 flex flex-col h-full bg-gray-900 border-r border-gray-800">
      <div className="p-4 border-b border-gray-800">
        <div className="flex items-center gap-2 mb-3">
          <Bot className="w-6 h-6 text-indigo-400" />
          <span className="font-bold text-white">AI Agent</span>
        </div>
        <button
          onClick={handleNew}
          className="w-full flex items-center gap-2 px-3 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {chats.map((chat) => (
          <div
            key={chat.id}
            className={`group flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer text-sm transition-colors ${
              chatId === chat.id ? 'bg-gray-700 text-white' : 'text-gray-400 hover:bg-gray-800 hover:text-white'
            }`}
          >
            <MessageSquare className="w-4 h-4 flex-shrink-0" />
            {editingId === chat.id ? (
              <input
                autoFocus
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitEdit(chat.id);
                  if (e.key === 'Escape') setEditingId(null);
                }}
                className="flex-1 bg-gray-600 px-1 rounded text-white text-sm outline-none"
              />
            ) : (
              <span
                className="flex-1 truncate"
                onClick={() => navigate(`/chat/${chat.id}`)}
              >
                {chat.title}
              </span>
            )}
            {editingId === chat.id ? (
              <div className="flex gap-1">
                <button onClick={() => commitEdit(chat.id)} className="text-green-400 hover:text-green-300">
                  <Check className="w-3 h-3" />
                </button>
                <button onClick={() => setEditingId(null)} className="text-gray-400 hover:text-white">
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <div className="hidden group-hover:flex gap-1">
                <button
                  onClick={(e) => { e.stopPropagation(); startEdit(chat.id, chat.title); }}
                  className="text-gray-400 hover:text-white"
                >
                  <Edit2 className="w-3 h-3" />
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); deleteChat(chat.id); }}
                  className="text-gray-400 hover:text-red-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="p-4 border-t border-gray-800 space-y-2">
        {user?.role === 'ADMIN' && (
          <Link
            to="/admin"
            className="flex items-center gap-2 px-3 py-2 text-sm text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
          >
            <Settings className="w-4 h-4" />
            Admin Panel
          </Link>
        )}
        <div className="flex items-center justify-between px-3 py-2">
          <span className="text-xs text-gray-500 truncate">{user?.email}</span>
          <button onClick={handleLogout} className="text-gray-400 hover:text-red-400 ml-2">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
