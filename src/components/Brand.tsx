import { Monitor, Moon, Sun } from 'lucide-react';
import logoMark from '@/assets/logo-mark.png';
import { useTheme, type ThemePreference } from '@/context/ThemeContext';

export function Logo({ subtitle = true }: { subtitle?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <img
        src={logoMark}
        alt="CEFR Edge"
        width={40}
        height={40}
        className="h-10 w-10 rounded-xl object-cover shadow-glow ring-1 ring-brand-500/30"
      />
      <div className="leading-tight">
        <p className="text-sm font-extrabold uppercase tracking-tight text-navy-800">
          CEFR <span className="italic text-brand-500">Edge</span>
        </p>
        {subtitle && <p className="text-[11px] text-navy-500">English for Uzbekistan</p>}
      </div>
    </div>
  );
}

/** Single icon button that flips between light and dark */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const { resolved, toggle } = useTheme();
  const dark = resolved === 'dark';
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      className={`relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl border border-navy-100 bg-surface text-navy-600 transition hover:bg-navy-50 hover:text-navy-800 ${className}`}
    >
      <Sun className={`absolute h-4 w-4 transition-all duration-300 ${dark ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-50 opacity-0'}`} />
      <Moon className={`absolute h-4 w-4 transition-all duration-300 ${dark ? 'rotate-90 scale-50 opacity-0' : 'rotate-0 scale-100 opacity-100'}`} />
    </button>
  );
}

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

/** Three-way picker for the settings page */
export function ThemePicker() {
  const { preference, setPreference } = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2 rounded-xl bg-navy-50 p-1">
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            role="radio"
            aria-checked={active}
            onClick={() => setPreference(value)}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition ${
              active ? 'bg-surface text-brand-700 shadow-soft' : 'text-navy-500 hover:text-navy-800'
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        );
      })}
    </div>
  );
}
