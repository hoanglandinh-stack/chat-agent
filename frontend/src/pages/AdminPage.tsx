import { Bot, Settings, BookOpen, FileText, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DocumentsManager } from '../components/admin/DocumentsManager.tsx';
import { SettingsForm } from '../components/admin/SettingsForm.tsx';
import { SkillsManager } from '../components/admin/SkillsManager.tsx';
import { UsersManager } from '../components/admin/UsersManager.tsx';

type Tab = 'settings' | 'skills' | 'documents' | 'users';

const tabs: { id: Tab; label: string; Icon: React.ElementType }[] = [
  { id: 'settings', label: 'LLM Settings', Icon: Settings },
  { id: 'skills', label: 'Skills', Icon: BookOpen },
  { id: 'documents', label: 'Documents', Icon: FileText },
  { id: 'users', label: 'Users', Icon: Users },
];

export function AdminPage() {
  const [active, setActive] = useState<Tab>('settings');

  return (
    <div className="flex h-full">
      <div className="w-48 bg-gray-900 border-r border-gray-800 p-4">
        <div className="flex items-center gap-2 mb-6">
          <Bot className="w-5 h-5 text-indigo-400" />
          <span className="text-sm font-semibold text-white">Admin Panel</span>
        </div>
        <nav className="space-y-1">
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setActive(id)}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                active === id
                  ? 'bg-indigo-600 text-white'
                  : 'text-gray-400 hover:text-white hover:bg-gray-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </nav>
        <div className="mt-6">
          <Link
            to="/"
            className="flex items-center gap-2 px-3 py-2 text-sm text-gray-500 hover:text-white transition-colors"
          >
            ← Back to Chat
          </Link>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-8 bg-gray-950">
        {active === 'settings' && <SettingsForm />}
        {active === 'skills' && <SkillsManager />}
        {active === 'documents' && <DocumentsManager />}
        {active === 'users' && <UsersManager />}
      </div>
    </div>
  );
}
