'use client';

import { useState, type ComponentType, type InputHTMLAttributes, type ReactNode } from 'react';
import { ChevronRight, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';

/** Card and background shared by the staff and patient sign-in screens. */
export function AuthShell({
  title,
  eyebrow,
  children,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[#f4f6fb]">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-[#96c8ff]/50 blur-3xl" />
      </div>
      <div className="relative mx-auto flex min-h-screen max-w-md items-center px-4 py-10">
        <section className="w-full rounded-3xl border border-white/70 bg-white/70 p-8 shadow-[0_20px_70px_rgba(15,23,42,0.08)] backdrop-blur-xl">
          <div className="mb-6 flex items-center gap-3">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-[#1c2e53] to-[#4768a9] text-white">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              {eyebrow && (
                <p className="text-xs uppercase tracking-[0.22em] text-slate-500">{eyebrow}</p>
              )}
              <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
            </div>
          </div>
          {children}
        </section>
      </div>
    </div>
  );
}

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'className'> & {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  icon?: ComponentType<{ className?: string }>;
  /** Shown opposite the label, e.g. "Forgot password?". */
  labelAside?: ReactNode;
  /** Shown inside the input, on the right. */
  trailing?: ReactNode;
};

export function AuthField({
  id,
  label,
  onChange,
  icon: Icon,
  labelAside,
  trailing,
  ...input
}: FieldProps) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <label htmlFor={id} className="block text-sm font-medium text-slate-700">
          {label}
        </label>
        {labelAside}
      </div>
      <div className="relative">
        {Icon && (
          <Icon className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
        )}
        <input
          id={id}
          required
          {...input}
          onChange={(e) => onChange(e.target.value)}
          className={`h-12 w-full rounded-2xl border border-slate-200 bg-white text-slate-900 outline-none transition focus:border-[#3e8ba8] focus:ring-2 focus:ring-[#99d6e4] ${
            Icon ? 'pl-12' : 'pl-4'
          } ${trailing ? 'pr-12' : 'pr-4'}`}
        />
        {trailing}
      </div>
    </div>
  );
}

/** Password input with a show/hide button. */
export function PasswordField(props: Omit<FieldProps, 'id' | 'type' | 'icon' | 'trailing'>) {
  const [visible, setVisible] = useState(false);
  return (
    <AuthField
      {...props}
      id="password"
      type={visible ? 'text' : 'password'}
      icon={Lock}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
        >
          {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
      }
    />
  );
}

export function AuthError({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
      {children}
    </div>
  );
}

export function AuthSubmit({
  busy,
  busyLabel,
  children,
}: {
  busy: boolean;
  busyLabel: string;
  children: ReactNode;
}) {
  return (
    <button
      disabled={busy}
      type="submit"
      className="group flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy ? busyLabel : children}
      {!busy && <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" />}
    </button>
  );
}

export function AuthLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="font-medium text-[#2f4f89] hover:underline">
      {children}
    </a>
  );
}
