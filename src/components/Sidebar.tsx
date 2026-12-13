import { Award, BarChart3, BookOpen, Layers, Trophy, ExternalLink, GraduationCap, Home, LogOut, Mic, PenLine, Settings as SettingsIcon, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { PageKey } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { Logo, ThemeToggle } from '@/components/Brand';
import { ADMIN_URL } from '@/services/api';
import { SeasonBadge } from '@/seasons';

type NavItem = { key: PageKey; label: string; icon: React.ComponentType<{ className?: string }>; isNew?: boolean };

const SECTIONS: { title: string | null; items: NavItem[] }[] = [
  { title: null, items: [{ key: 'dashboard', label: 'Dashboard', icon: Home }] },
  {
    title: 'Practice',
    items: [
      { key: 'speaking', label: 'AI Speaking Tutor', icon: Sparkles, isNew: true },
      { key: 'grammar', label: 'Grammar Academy', icon: BookOpen, isNew: true },
      { key: 'levels', label: 'Level Path', icon: Layers, isNew: true },
      { key: 'exam', label: 'Mock Exam', icon: Award, isNew: true },
      { key: 'pronunciation', label: 'Pronunciation Lab', icon: Mic },
      { key: 'writing', label: 'Writing Checker', icon: PenLine },
      { key: 'cefr', label: 'CEFR Practice', icon: GraduationCap },
    ],
  },
  {
    title: 'Progress & community',
    items: [
      { key: 'progress', label: 'Learning Progress', icon: BarChart3 },
      { key: 'leaderboard', label: 'Leaderboard', icon: Trophy, isNew: true },
    ],
  },
  { title: null, items: [{ key: 'settings', label: 'Settings', icon: SettingsIcon }] },
];

interface SidebarProps {
  current: PageKey;
  onNavigate: (p: PageKey) => void;
  /** Mobile drawer state; the sidebar is always visible from lg up */
  open: boolean;
  onClose: () => void;
}

export function Sidebar({ current, onNavigate, open, onClose }: SidebarProps) {
  const { user, logout } = useAuth();
  const initials = (user?.name || user?.username || '?')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <>
      <div
        onClick={onClose}
        className={`print:hidden fixed inset-0 z-40 bg-navy-900/40 backdrop-blur-sm transition-opacity lg:hidden ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />
      <aside
        className={`app-chrome print:hidden season-glass fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-navy-100 bg-surface transition-transform duration-300 lg:static lg:w-64 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 pb-2 pt-5">
          <Logo />
          <button onClick={onClose} aria-label="Close menu" className="rounded-lg p-1.5 text-navy-400 hover:bg-navy-50 lg:hidden">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pb-1">
          <SeasonBadge />
        </div>

        <nav className="mt-2 flex-1 space-y-1 overflow-y-auto px-3">
          {SECTIONS.map((section, si) => (
            <div key={si} className={si ? 'pt-3' : ''}>
              {section.title && (
                <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-navy-400">{section.title}</p>
              )}
              <div className="space-y-1">
                {section.items.map((item) => {
                  const active = current === item.key;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      onClick={() => onNavigate(item.key)}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        active ? 'bg-brand-50 text-brand-700' : 'text-navy-600 hover:bg-navy-50 hover:text-navy-800'
                      }`}
                    >
                      {active && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-brand-600" />}
                      <Icon className={`h-[18px] w-[18px] transition group-hover:scale-110 ${active ? 'text-brand-600' : 'text-navy-400'}`} />
                      {item.label}
                      {item.isNew && !active && (
                        <span className="ml-auto rounded-full bg-gradient-to-r from-amber-400 to-orange-400 px-1.5 py-px text-[9px] font-bold uppercase text-navy-900">New</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {user?.isStaff && (
            <a
              href={ADMIN_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-4 flex w-full items-center gap-3 rounded-xl border border-dashed border-navy-200 px-3 py-2.5 text-sm font-medium text-navy-600 transition hover:border-brand-300 hover:text-brand-700"
            >
              <ShieldCheck className="h-[18px] w-[18px] text-navy-400" />
              Admin panel
              <ExternalLink className="ml-auto h-3.5 w-3.5 text-navy-400" />
            </a>
          )}
        </nav>

        <div className="border-t border-navy-100 p-3">
          <div className="mb-2 flex items-center gap-3 rounded-xl px-2 py-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-xs font-bold text-white">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-navy-800">{user?.name}</p>
              <p className="truncate text-[11px] text-navy-500">{user?.isDemo ? 'Demo account' : user?.email}</p>
            </div>
            <ThemeToggle />
          </div>
          <button
            onClick={() => void logout()}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-navy-500 transition hover:bg-navy-50 hover:text-navy-800"
          >
            <LogOut className="h-4 w-4" /> {user?.isDemo ? 'Exit demo' : 'Sign out'}
          </button>
        </div>
      </aside>
    </>
  );
}
