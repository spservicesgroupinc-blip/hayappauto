import React, { useState } from 'react';
import {
  Calculator,
  Check,
  FileText,
  FolderSearch,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { HaysLogo } from './HaysLogo';
import { PWAInstallButton } from './PWAInstallButton';
import type { BoardId, WorkspaceId } from '../types/operations';

export interface WorkspaceNavItem {
  id: WorkspaceId;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const WORKSPACE_NAV: WorkspaceNavItem[] = [
  {
    id: 'chat',
    label: 'AI Operations Chat',
    shortDesc: 'Master voice & text controller',
    icon: MessageSquare,
  },
  {
    id: 'change-orders',
    label: 'Change Order Board',
    shortDesc: 'Live CO status & PDF preview',
    icon: FileText,
  },
  {
    id: 'estimating',
    label: 'Estimating Board',
    shortDesc: 'Xactimate audits & supplements',
    icon: Calculator,
  },
  {
    id: 'vault',
    label: 'Document Vault',
    shortDesc: 'Collected PDFs, sheets & drafts',
    icon: FolderSearch,
  },
];

interface SidebarProps {
  isMobile: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({ isMobile }) => {
  const {
    activeWorkspace,
    setActiveWorkspace,
    activeBoard,
    setActiveBoard,
    chatExpanded,
    setChatExpanded,
    sidebarOpen,
    setSidebarOpen,
    sessions,
    activeSession,
    createNewSession,
    selectSession,
    renameSession,
    deleteSession,
    documents,
    openConfirm,
    showToast,
  } = useApp();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const handleNavClick = (id: WorkspaceId) => {
    if (isMobile) {
      setActiveWorkspace(id);
      setSidebarOpen(false);
    } else if (id === 'chat') {
      setActiveWorkspace('chat');
      setChatExpanded(true);
    } else {
      setActiveBoard(id as BoardId);
      setActiveWorkspace(id);
      setChatExpanded(false);
    }
  };

  const handleStartRename = (id: string, currentTitle: string) => {
    setEditingId(id);
    setEditingTitle(currentTitle);
  };

  const handleSaveRename = (id: string) => {
    if (editingTitle.trim()) {
      renameSession(id, editingTitle.trim());
    }
    setEditingId(null);
  };

  const handleDeleteSession = (id: string, title: string) => {
    openConfirm({
      title: 'Delete Chat Thread?',
      description: `Remove "${title}" from this device? Any Google Drive PDFs, workbooks, and Gmail drafts created in it remain untouched.`,
      confirmLabel: 'Delete Thread',
      destructive: true,
      onConfirm: () => {
        deleteSession(id);
        showToast('Chat thread removed.', 'info');
      },
    });
  };

  const asideClasses = isMobile
    ? `fixed inset-y-0 left-0 z-40 flex h-full w-[260px] max-w-[85vw] flex-col border-r border-[var(--line)] bg-[var(--sidebar)] text-[var(--foreground)] transition-transform duration-200 ease-out ${
        sidebarOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
      }`
    : `flex h-full shrink-0 flex-col border-r border-[var(--line)] bg-[var(--sidebar)] text-[var(--foreground)] transition-[width,opacity] duration-200 ease-out overflow-hidden ${
        sidebarOpen ? 'w-[252px] opacity-100' : 'w-0 border-r-0 opacity-0 pointer-events-none'
      }`;

  return (
    <>
      {isMobile && sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[1px]"
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        id="ops-sidebar"
        aria-label="Hays+Sons Operations Navigation"
        aria-hidden={!sidebarOpen}
        className={asideClasses}
      >
        {/* Brand Header */}
        <div className="flex h-[60px] shrink-0 items-center justify-between px-4">
          <div className="flex items-center gap-2.5 text-[var(--foreground)]">
            <HaysLogo width={36} height={22} />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[15px] font-bold tracking-tight text-[var(--foreground)]">
                Hays+Sons
              </p>
              <p className="truncate text-[10.5px] font-medium text-[var(--muted)]">
                Complete Restoration
              </p>
            </div>
          </div>

          {isMobile && (
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation sidebar"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          {/* Primary New Chat Button */}
          <button
            type="button"
            onClick={() => {
              createNewSession(true);
              if (isMobile) setSidebarOpen(false);
            }}
            className="mb-4 mt-1 flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--hover)]"
          >
            <Plus className="h-4 w-4 text-[var(--brand)]" />
            <span className="whitespace-nowrap">New Operations Chat</span>
          </button>

          {/* Workspaces / Live Boards Navigation */}
          <nav aria-label="Operations Workspaces" className="space-y-1">
            <p className="px-2.5 pb-1 text-[11px] font-medium text-[var(--subtle)]">
              Live Boards
            </p>
            {WORKSPACE_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = isMobile
                ? activeWorkspace === item.id
                : item.id === 'chat'
                  ? chatExpanded
                  : !chatExpanded && activeBoard === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
                    isActive
                      ? 'bg-[var(--surface)] text-[var(--foreground)] font-semibold'
                      : 'text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)] font-medium'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[var(--brand)]' : 'text-[var(--muted)]'
                      }`}
                    />
                    <span className="truncate text-[13px]">{item.label}</span>
                  </span>
                  {item.id === 'vault' && documents.length > 0 && (
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--subtle)]">
                      {documents.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Multi-Session Thread Manager */}
          <div className="mt-5">
            <div className="flex items-center justify-between px-2.5 pb-1.5">
              <p className="text-[11px] font-medium text-[var(--subtle)]">Chat Threads</p>
              <span className="font-mono text-[11px] tabular-nums text-[var(--subtle)]">
                {sessions.length}
              </span>
            </div>

            <ul className="space-y-0.5" aria-label="Saved chat threads">
              {sessions.map((session) => {
                const isSelected = activeSession?.id === session.id;
                const isEditing = editingId === session.id;

                return (
                  <li key={session.id} className="group relative">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSaveRename(session.id);
                        }}
                        className="flex items-center gap-1 rounded-lg bg-[var(--surface)] px-2 py-1.5"
                      >
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          aria-label="Edit chat thread title"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="min-w-0 flex-1 bg-transparent text-xs text-[var(--foreground)] outline-none"
                        />
                        <button
                          type="submit"
                          aria-label="Save thread title"
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--foreground)] hover:bg-[var(--hover)]"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div
                        className={`flex items-center justify-between gap-1 rounded-lg px-2.5 py-1.5 transition ${
                          isSelected
                            ? 'bg-[var(--surface)] text-[var(--foreground)]'
                            : 'text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            selectSession(session.id);
                            if (isMobile) setSidebarOpen(false);
                          }}
                          className="min-w-0 flex-1 py-1 text-left"
                        >
                          <span className="block truncate text-xs font-medium">{session.title}</span>
                          <span className="block text-[10.5px] text-[var(--subtle)] tabular-nums">
                            {session.messages.length}{' '}
                            {session.messages.length === 1 ? 'message' : 'messages'}
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => handleStartRename(session.id, session.title)}
                            aria-label={`Rename ${session.title}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--subtle)] hover:bg-[var(--canvas)] hover:text-[var(--foreground)]"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSession(session.id, session.title)}
                            aria-label={`Delete ${session.title}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--subtle)] hover:bg-[var(--canvas)] hover:text-[var(--brand)]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Footer & PWA Install */}
        <div className="shrink-0 space-y-3 border-t border-[var(--line)] p-3.5">
          <PWAInstallButton />
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#dc2626] text-[11px] font-bold text-white">
              FW
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-xs font-semibold text-[var(--foreground)]">Fort Wayne</p>
              <p className="truncate text-[11px] text-[var(--subtle)]">Operations Suite</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
