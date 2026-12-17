import { useRef, type ChangeEvent, type ReactNode } from 'react';
import {
  BookOpenCheck,
  BookOpenText,
  CalendarClock,
  Download,
  Languages,
  LogOut,
  MapPinned,
  Menu,
  Mic2,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  X,
} from 'lucide-react';
import type { CmsSection, CmsWorkspace } from '../lib/types';
import { CMS_PAGES, MODULES, type CmsPage, type Toast } from '../utils/cms';
import { ToastMessage } from './ToastMessage';

export function CmsLayout({
  activePage,
  activeSection,
  workspaceType,
  toast,
  menuOpen,
  sidebarCollapsed,
  busyRefresh,
  busyImport,
  onPageChange,
  onSectionChange,
  onToggleMenu,
  onToggleSidebar,
  onCloseToast,
  onRefresh,
  onImport,
  onLogout,
  children,
}: {
  activePage: CmsPage;
  activeSection: CmsSection;
  workspaceType: CmsWorkspace;
  toast: Toast;
  menuOpen: boolean;
  sidebarCollapsed: boolean;
  busyRefresh: boolean;
  busyImport: boolean;
  onPageChange: (page: CmsPage) => void;
  onSectionChange: (section: CmsSection) => void;
  onToggleMenu: () => void;
  onToggleSidebar: () => void;
  onCloseToast: () => void;
  onRefresh: () => void;
  onImport: (file: File) => void;
  onLogout: () => void;
  children: ReactNode;
}) {
  const currentWorkspace = MODULES.find((module) => module.value === workspaceType)!;
  const lockscreenActive = activeSection === 'LOCK_SCREEN';
  const importInput = useRef<HTMLInputElement>(null);

  function selectImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onImport(file);
  }

  return (
    <main className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className={`sidebar ${menuOpen ? 'open' : ''} ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <button
          className="desktop-collapse"
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
        <div className="sidebar-top">
          <div className="brand-lockup">
            <span><BookOpenCheck size={21} /></span>
            <strong>AI Learning English</strong>
          </div>
          <button className="mobile-close" type="button" onClick={onToggleMenu} aria-label="Close menu">
            <X size={19} />
          </button>
        </div>

        <div className="sidebar-label">Learning modules</div>
        <nav className="sidebar-nav" aria-label="Learning modules">
          {MODULES.map((module) => {
            const ModuleIcon = module.value === 'VOICE_PRACTICE'
              ? Mic2
              : module.value === 'READING'
                ? BookOpenText
                : module.value === 'WORD_MASTERY'
                  ? Languages
                  : MapPinned;
            return (
              <button
                key={module.value}
                type="button"
                className={!lockscreenActive && module.value === workspaceType ? 'active' : ''}
                onClick={() => {
                  onSectionChange(module.value);
                  if (menuOpen) onToggleMenu();
                }}
                title={sidebarCollapsed ? module.label : undefined}
              >
                <span className="nav-icon"><ModuleIcon size={17} /></span>
                <span className="nav-copy">
                  <strong>{module.label}</strong>
                  <small>{module.hint}</small>
                </span>
              </button>
            );
          })}
          <button
            type="button"
            className={lockscreenActive ? 'active' : ''}
            onClick={() => {
              onSectionChange('LOCK_SCREEN');
              if (menuOpen) onToggleMenu();
            }}
            title={sidebarCollapsed ? 'Lock Screen' : undefined}
          >
            <span className="nav-icon"><CalendarClock size={17} /></span>
            <span className="nav-copy">
              <strong>Lock Screen</strong>
              <small>Popup &amp; Quiz schedules</small>
            </span>
          </button>
        </nav>

        <div className="sidebar-spacer" />
        <button className="logout-button" type="button" onClick={onLogout} title={sidebarCollapsed ? 'Sign out' : undefined}>
          <LogOut size={16} /> <span>Sign out</span>
        </button>
      </aside>

      {menuOpen && <button className="sidebar-scrim" type="button" onClick={onToggleMenu} aria-label="Close menu" />}

      <section className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <div className="topbar-title">
              <button className="mobile-menu" type="button" onClick={onToggleMenu} aria-label="Open menu">
                <Menu size={20} />
              </button>
              <div>
                <span>Content management</span>
                <strong>{lockscreenActive ? 'Lock Screen' : currentWorkspace.label}</strong>
              </div>
            </div>
            {!lockscreenActive && (
              <>
                <input
                  ref={importInput}
                  className="visually-hidden"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={selectImportFile}
                  tabIndex={-1}
                />
                <button
                  className="header-import-box"
                  type="button"
                  disabled={busyImport}
                  onClick={() => importInput.current?.click()}
                >
                  <Download size={17} />
                  <span className="header-import-copy">
                    <strong>{busyImport ? 'Importing…' : 'Import data'}</strong>
                    <small>Upload CSV</small>
                  </span>
                </button>
              </>
            )}
          </div>
          <div className="topbar-actions">
            <button className="icon-button" type="button" onClick={onRefresh} disabled={busyRefresh} aria-label="Refresh current page">
              <RefreshCw className={busyRefresh ? 'spin' : ''} size={17} />
            </button>
          </div>
        </header>

        <div className="workspace" id="main-content">
          {!lockscreenActive && (
            <nav className="module-switcher resource-switcher" aria-label="Content resources">
              {CMS_PAGES.map((page) => (
                <button
                  key={page.value}
                  type="button"
                  className={page.value === activePage ? 'active' : ''}
                  onClick={() => onPageChange(page.value)}
                >
                  <span>{page.label}</span>
                  <small>{page.description}</small>
                </button>
              ))}
            </nav>
          )}

          {children}
        </div>
      </section>
      <ToastMessage toast={toast} onClose={onCloseToast} />
    </main>
  );
}
