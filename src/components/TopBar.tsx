import React from 'react';
import {
  Columns2,
  HelpCircle,
  Maximize2,
  Moon,
  PanelLeft,
  Settings,
  SquarePen,
  Sun,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { BoardId, WorkspaceId } from '../types/operations';

const BOARD_SUBTITLES: Record<BoardId, string> = {
  'change-orders': 'Live Change Order Board synced with chat',
  estimating: 'Live Estimating & Supplement Board',
  vault: 'Interactive Document Vault & PDF Preview',
};

const MOBILE_TITLES: Record<WorkspaceId, string> = {
  chat: 'Hays+Sons Assistant',
  'change-orders': 'Change Order Board',
  estimating: 'Estimating Board',
  vault: 'Document Vault',
};

interface TopBarProps {
  isMobile: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({ isMobile }) => {
  const {
    activeWorkspace,
    activeBoard,
    chatExpanded,
    setChatExpanded,
    sidebarOpen,
    setSidebarOpen,
    theme,
    toggleTheme,
    setSettingsOpen,
    setHelpOpen,
    connectionState,
    connectionLabel,
    createNewSession,
  } = useApp();

  const statusTextColor =
    connectionState === 'error'
      ? 'text-[var(--brand)]'
      : connectionState === 'working'
        ? 'text-[var(--warning)]'
        : connectionState === 'ready'
          ? 'text-[var(--success)]'
          : 'text-[var(--subtle)]';

  return (
    <header className="flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--canvas)] px-3.5 sm:px-5">
      {/* Left Zone: Sidebar Toggle + Title */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={() => setSidebarOpen((prev) => !prev)}
          aria-label={sidebarOpen ? 'Collapse navigation sidebar' : 'Expand navigation sidebar'}
          aria-expanded={sidebarOpen}
          aria-controls="ops-sidebar"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
        >
          <PanelLeft className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1 className="truncate text-[15px] font-semibold tracking-tight text-[var(--foreground)] sm:text-[16px]">
            {isMobile ? MOBILE_TITLES[activeWorkspace] : 'Hays+Sons Operations Assistant'}
          </h1>
          {!isMobile && (
            <span className="hidden truncate text-xs text-[var(--subtle)] xl:inline">
              {chatExpanded ? 'Full-Screen Conversational Mode' : BOARD_SUBTITLES[activeBoard]}
            </span>
          )}
        </div>
      </div>

      {/* Right Zone: Connection State + Layout Toggle + Controls */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <div
          role="status"
          aria-live="polite"
          className="mr-1.5 hidden items-center gap-1.5 text-xs md:flex"
        >
          <span className="text-[var(--subtle)]">Operations Suite</span>
          <span aria-hidden="true" className="text-[var(--line)]">
            /
          </span>
          <span className={`font-medium whitespace-nowrap ${statusTextColor}`}>
            {connectionLabel}
          </span>
        </div>

        {/* Desktop Split-Board / Full-Screen Chat Toggle */}
        {!isMobile && (
          <button
            type="button"
            onClick={() => setChatExpanded((prev) => !prev)}
            aria-label={chatExpanded ? 'Show live visual board' : 'Expand chat full-screen'}
            aria-pressed={chatExpanded}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--foreground)] transition hover:bg-[var(--hover)] whitespace-nowrap"
          >
            {chatExpanded ? (
              <>
                <Columns2 className="h-3.5 w-3.5 text-[var(--brand)]" />
                <span>Show Live Board</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5 text-[var(--muted)]" />
                <span>Expand Chat</span>
              </>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          aria-label="Service diagnostics and help"
          title="Connection help"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
        >
          <HelpCircle className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-pressed={theme === 'dark'}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
        >
          {theme === 'dark' ? (
            <Sun className="h-[18px] w-[18px]" />
          ) : (
            <Moon className="h-[18px] w-[18px]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Open connection settings"
          title="Connection settings"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
        >
          <Settings className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={() => createNewSession(true)}
          aria-label="Start new chat thread"
          title="New chat"
          className="hidden h-9 items-center gap-1.5 rounded-lg bg-[#dc2626] px-3 text-xs font-semibold text-white transition hover:bg-[#b91c1c] whitespace-nowrap sm:inline-flex"
        >
          <SquarePen className="h-3.5 w-3.5" />
          <span>New Chat</span>
        </button>
      </div>
    </header>
  );
};
