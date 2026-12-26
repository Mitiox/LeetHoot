import { BarChart3, Moon, Sun, User } from 'lucide-react';

interface HeaderProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  username: string;
  onOpenProfile: () => void;
  statsActive: boolean;
  onToggleStats: () => void;
}

export function Header({
  theme,
  onToggleTheme,
  username,
  onOpenProfile,
  statsActive,
  onToggleStats,
}: HeaderProps) {
  return (
    <header className="flex items-center justify-between gap-4 pt-8 pb-2">
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src="/logo.png"
          alt="LeetHoot"
          className="w-8 h-8 object-contain shrink-0 select-none"
          draggable={false}
        />
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-neo-primary truncate">
            LeetHoot
          </h1>
          {username && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="font-mono text-xs text-neo-muted hover:text-neo-primary truncate cursor-pointer transition-colors"
            >
              @{username}
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenProfile}
          className="neo-btn w-9 h-9 rounded-full flex items-center justify-center text-neo-secondary hover:text-neo-primary"
          title={username ? `Profile (@${username})` : 'Profile & Backup'}
          aria-label="Profile and backup"
        >
          <User className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleStats}
          className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-all ${
            statsActive
              ? 'neo-inset-sm'
              : 'neo-btn text-neo-secondary hover:text-neo-primary'
          }`}
          style={statsActive ? { color: 'var(--neo-accent)' } : undefined}
          title={statsActive ? 'Back to Tracker (S)' : 'Statistics (S)'}
          aria-label="Statistics"
          aria-pressed={statsActive}
        >
          <BarChart3 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="neo-btn w-9 h-9 rounded-full flex items-center justify-center text-neo-secondary hover:text-neo-primary"
          title={theme === 'dark' ? 'Switch to light mode (T)' : 'Switch to dark mode (T)'}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
