import { Outlet } from 'react-router-dom';
import { useEffect, useState, useCallback } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { UserSelectionModal, useUserSelection } from './UserSelectionModal';
import { hydrateAllStores } from '../../store';
import { useTheme } from '../../hooks/useTheme';

const COLLAPSED_W = 72;
const EXPANDED_W = 240;

export default function AppLayout() {
  useTheme();

  useEffect(() => {
    hydrateAllStores().catch((err) => {
      console.error('[AppLayout] hydrateAllStores 失败:', err);
    });
  }, []);

  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('sidebar-collapsed') === 'true'; } catch { return false; }
  });

  const [mobileOpen, setMobileOpen] = useState(false);
  const userSelection = useUserSelection();

  const toggleSidebar = useCallback(() => {
    setCollapsed((prev: boolean) => {
      const next = !prev;
      try { localStorage.setItem('sidebar-collapsed', String(next)); } catch { /* noop */ }
      return next;
    });
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <Sidebar collapsed={collapsed} mobileOpen={mobileOpen} onToggle={toggleSidebar} onMobileClose={() => setMobileOpen(false)} />
      <div className="transition-all duration-300" style={{ marginLeft: `${collapsed ? COLLAPSED_W : EXPANDED_W}px` }}>
        <Header
          onMobileMenuClick={() => setMobileOpen(true)}
          onOpenUserSelection={userSelection.openModal}
        />
        <main className="mx-auto max-w-[1800px] p-5 md:p-6 lg:p-7">
          <Outlet />
        </main>
      </div>

      {/* 全局用户选择浮窗 */}
      <UserSelectionModal
        open={userSelection.open}
        onClose={userSelection.closeModal}
      />
    </div>
  );
}
