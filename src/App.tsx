import React, { useEffect, useState } from 'react';
import {
  Calculator,
  FileText,
  FolderSearch,
  MessageSquare,
  PanelRightClose,
} from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { SettingsModal } from './components/SettingsModal';
import { ConnectionHelpModal } from './components/ConnectionHelpModal';
import { ConfirmModal } from './components/ConfirmModal';
import { ToastContainer } from './components/ToastContainer';
import { ChatWorkspace } from './workspaces/ChatWorkspace';
import { ChangeOrderStudio } from './workspaces/ChangeOrderStudio';
import { EstimatingEngine } from './workspaces/EstimatingEngine';
import { DocumentVault } from './workspaces/DocumentVault';
import type { BoardId, WorkspaceId } from './types/operations';

const BOARD_TABS: {
  id: BoardId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'change-orders', label: 'Change Order Board', shortLabel: 'Change Orders', icon: FileText },
  { id: 'estimating', label: 'Estimating Board', shortLabel: 'Estimating', icon: Calculator },
  { id: 'vault', label: 'Document Vault', shortLabel: 'Vault', icon: FolderSearch },
];

const MOBILE_TABS: {
  id: WorkspaceId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'change-orders', label: 'CO Board', icon: FileText },
  { id: 'estimating', label: 'Estimating', icon: Calculator },
  { id: 'vault', label: 'Vault', icon: FolderSearch },
];

const OperationsShell: React.FC = () => {
  const {
    activeWorkspace,
    setActiveWorkspace,
    activeBoard,
    setActiveBoard,
    chatExpanded,
    setChatExpanded,
    sidebarOpen,
    setSidebarOpen,
    settingsOpen,
    setSettingsOpen,
    helpOpen,
    setHelpOpen,
    confirmDialog,
    closeConfirm,
    documents,
    liveChangeOrder,
    liveEstimating,
    busy,
    stopAgentCommand,
  } = useApp();

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const sync = () => {
      const mobile = mq.matches;
      setIsMobile(mobile);
      setSidebarOpen(!mobile);
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [setSidebarOpen]);

  // Global Escape key handling for modals & mobile drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmDialog.open) {
        closeConfirm();
      } else if (settingsOpen) {
        setSettingsOpen(false);
      } else if (helpOpen) {
        setHelpOpen(false);
      } else if (isMobile && sidebarOpen) {
        setSidebarOpen(false);
      } else if (busy) {
        stopAgentCommand();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    confirmDialog.open,
    closeConfirm,
    settingsOpen,
    setSettingsOpen,
    helpOpen,
    setHelpOpen,
    isMobile,
    sidebarOpen,
    setSidebarOpen,
    busy,
    stopAgentCommand,
  ]);

  const renderActiveBoard = () => {
    if (activeBoard === 'change-orders') return <ChangeOrderStudio />;
    if (activeBoard === 'estimating') return <EstimatingEngine />;
    return <DocumentVault />;
  };

  const estimatingCount =
    liveEstimating.xactimateFiles.length + liveEstimating.openJobs.length;

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--canvas)] text-[var(--foreground)]">
      <Sidebar isMobile={isMobile} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar isMobile={isMobile} />

        {/* Mobile Top View Switcher: Chat primary default + peek at Live Boards */}
        {isMobile && (
          <nav
            aria-label="Mobile workspace view switcher"
            className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[var(--line)] bg-[var(--sidebar)] px-2.5 py-1.5"
          >
            {MOBILE_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeWorkspace === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveWorkspace(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                    isActive
                      ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-xs'
                      : 'text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isActive ? 'text-[var(--brand)]' : 'text-[var(--muted)]'
                    }`}
                  />
                  <span>{tab.label}</span>
                  {tab.id === 'vault' && documents.length > 0 && (
                    <span className="font-mono text-[10.5px] tabular-nums text-[var(--subtle)]">
                      {documents.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Main Workspace Stage */}
        <main className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {isMobile ? (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              {activeWorkspace === 'chat' && <ChatWorkspace />}
              {activeWorkspace === 'change-orders' && <ChangeOrderStudio />}
              {activeWorkspace === 'estimating' && <EstimatingEngine />}
              {activeWorkspace === 'vault' && <DocumentVault />}
            </div>
          ) : (
            <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
              {/* Persistent Master Controller: AI Operations Chat */}
              <section
                aria-label="AI Operations Chat"
                className={`flex min-h-0 min-w-0 flex-col overflow-hidden transition-all duration-200 ${
                  chatExpanded
                    ? 'flex-1'
                    : 'w-[48%] min-w-[400px] max-w-[660px] shrink-0 border-r border-[var(--line)]'
                }`}
              >
                <ChatWorkspace isSplitView={!chatExpanded} />
              </section>

              {/* Right Live Visual Board Pane */}
              {!chatExpanded && (
                <section
                  aria-label="Live Operations Board"
                  className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--canvas)]"
                >
                  {/* Board Switcher Header */}
                  <div className="flex h-[46px] shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--sidebar)] px-3">
                    <div
                      role="tablist"
                      aria-label="Live operational boards"
                      className="flex min-w-0 items-center gap-1"
                    >
                      {BOARD_TABS.map((tab) => {
                        const Icon = tab.icon;
                        const active = activeBoard === tab.id;
                        const badgeCount =
                          tab.id === 'vault'
                            ? documents.length
                            : tab.id === 'estimating' && estimatingCount > 0
                              ? estimatingCount
                              : tab.id === 'change-orders' && liveChangeOrder?.coTab
                                ? liveChangeOrder.coTab
                                : null;

                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setActiveBoard(tab.id)}
                            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition whitespace-nowrap ${
                              active
                                ? 'bg-[var(--surface)] text-[var(--foreground)]'
                                : 'text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]'
                            }`}
                          >
                            <Icon
                              className={`h-3.5 w-3.5 shrink-0 ${
                                active ? 'text-[var(--brand)]' : 'text-[var(--muted)]'
                              }`}
                            />
                            <span>{tab.shortLabel}</span>
                            {badgeCount !== null && badgeCount !== 0 && (
                              <span className="font-mono text-[10.5px] tabular-nums text-[var(--subtle)]">
                                {badgeCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setChatExpanded(true)}
                      aria-label="Collapse visual board and expand chat full-screen"
                      title="Expand chat full-screen"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
                    >
                      <PanelRightClose className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Active Live Board Content */}
                  <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                    {renderActiveBoard()}
                  </div>
                </section>
              )}
            </div>
          )}
        </main>
      </div>

      <SettingsModal />
      <ConnectionHelpModal />
      <ConfirmModal />
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <OperationsShell />
    </AppProvider>
  );
}
