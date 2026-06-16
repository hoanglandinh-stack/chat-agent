import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client.ts';
import { useAuthStore } from '../../store/auth.store.ts';

interface User {
  id: string;
  email: string;
  username: string;
  role: 'USER' | 'ADMIN';
  created_at: number;
}

export function UsersManager() {
  const [users, setUsers] = useState<User[]>([]);
  const currentUser = useAuthStore((s) => s.user);

  const load = async () => {
    const res = await api.get<User[]>('/admin/users');
    setUsers(res.data);
  };

  useEffect(() => { load(); }, []);

  const toggleRole = async (user: User) => {
    const newRole = user.role === 'ADMIN' ? 'USER' : 'ADMIN';
    await api.patch(`/admin/users/${user.id}/role`, { role: newRole });
    await load();
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this user?')) return;
    await api.delete(`/admin/users/${id}`);
    await load();
  };

  return (
    <div>
      <h2 className="text-lg font-semibold text-white mb-4">Users</h2>
      <div className="space-y-2">
        {users.map((u) => (
          <div key={u.id} className="flex items-center justify-between bg-gray-800 rounded-xl px-4 py-3">
            <div>
              <p className="text-white font-medium text-sm">{u.username}</p>
              <p className="text-gray-400 text-xs">{u.email}</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => u.id !== currentUser?.id && toggleRole(u)}
                disabled={u.id === currentUser?.id}
                className={`text-xs px-2 py-1 rounded-full font-medium transition-colors ${
                  u.role === 'ADMIN'
                    ? 'bg-indigo-900 text-indigo-300 hover:bg-indigo-800'
                    : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {u.role}
              </button>
              {u.id !== currentUser?.id && (
                <button
                  onClick={() => remove(u.id)}
                  className="text-gray-500 hover:text-red-400 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
