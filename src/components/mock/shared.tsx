import type { ReactNode } from 'react';
import { Clock } from 'lucide-react';
import { Button, Spinner } from '@/components/ui';
import { formatClock } from './utils';

export function TimerBadge({ remaining }: { remaining: number }) {
  return (
    <div
      role="timer"
      aria-label="Time left"
      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold ${remaining < 300_000 ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-navy-100 bg-surface text-navy-700'}`}
    >
      <Clock className="h-4 w-4" /> {formatClock(remaining)}
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
      {children}
    </div>
  );
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="fixed inset-0 z-50 flex items-center justify-center bg-navy-900/50 p-4 backdrop-blur-sm">
      <div className="card w-full max-w-sm p-6">
        <h2 id="confirm-title" className="text-lg font-bold text-navy-800">{title}</h2>
        <div className="mt-2 text-sm text-navy-500">{body}</div>
        <div className="mt-5 flex gap-3">
          <Button variant="ghost" className="flex-1" onClick={onCancel} disabled={busy}>Keep working</Button>
          <Button className="flex-1" onClick={onConfirm} disabled={busy}>
            {busy ? <Spinner /> : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
