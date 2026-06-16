import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar.tsx';

export function AppShell() {
  return (
    <div className="flex h-full bg-gray-950 text-gray-100">
      <Sidebar />
      <main className="flex-1 overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}
