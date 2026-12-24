'use client';

import { AuthLink } from '@/components/auth/auth-ui';
import { LoginForm } from '@/components/auth/login-form';
import { useAuth } from '@/lib/auth/auth-context';
import { Sparkles, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';

function describeError(message: string): string {
  if (/failed to fetch|networkerror|cors/i.test(message)) {
    return 'Unable to reach authentication API. Ensure API is running on port 3001 and web/api origins are allowed.';
  }
  const text = message
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const short = text.length > 220 ? `${text.slice(0, 220)}...` : text;
  return short || 'Login failed. Please try again.';
}

export default function LoginPage() {
  const { login } = useAuth();

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#f4f6fb]">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-[#96c8ff]/50 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-72 w-72 rounded-full bg-[#9be7c4]/40 blur-3xl" />
      </div>

      <div className="relative mx-auto grid min-h-screen max-w-6xl grid-cols-1 gap-6 px-4 py-10 md:px-8 lg:grid-cols-[1.2fr_1fr] lg:items-center">
        <motion.section
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="rounded-3xl border border-white/70 bg-white/70 p-8 shadow-[0_20px_70px_rgba(15,23,42,0.08)] backdrop-blur-xl md:p-10"
        >
          <div className="mb-8 flex items-center gap-3">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-[#1c2e53] to-[#4768a9] text-white">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.22em] text-slate-500">Secure Access</p>
              <h1 className="text-2xl font-semibold text-slate-900">CareLoop Admin</h1>
            </div>
          </div>

          <div className="mb-8">
            <h2 className="text-3xl font-semibold tracking-tight text-slate-950 md:text-4xl">
              Sign in to your
              <span className="ml-2 bg-gradient-to-r from-[#2f4f89] to-[#3e8ba8] bg-clip-text text-transparent">
                operations dashboard
              </span>
            </h2>
            <p className="mt-3 max-w-xl text-slate-600">
              Authentication is validated against backend database credentials. No passwords or
              secrets are stored in frontend code.
            </p>
          </div>

          <LoginForm
            login={login}
            redirectTo="/admin"
            forgotHref="/forgot-password"
            emailLabel="Work Email"
            emailPlaceholder="admin@demo.careloop"
            describeError={describeError}
          />

          <p className="mt-6 text-sm text-slate-600">
            New practice? <AuthLink href="/signup">Create an account</AuthLink>
          </p>
        </motion.section>

        <motion.aside
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08 }}
          className="rounded-3xl border border-white/70 bg-gradient-to-b from-[#1f3b66] to-[#0f253f] p-8 text-white shadow-[0_20px_70px_rgba(15,23,42,0.16)] md:p-10"
        >
          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs uppercase tracking-[0.18em] text-sky-100">
            <Sparkles className="h-3.5 w-3.5" />
            Apple-style Experience
          </div>

          <h3 className="text-2xl font-semibold leading-tight">
            Fast, polished operations for your practice
          </h3>
          <p className="mt-4 text-sm leading-relaxed text-sky-100/90">
            Monitor growth, staff trends, patient flow, and monthly health indicators in one
            interactive command center.
          </p>

          <div className="mt-8 space-y-3">
            {[
              'Database-backed admin authentication',
              'HTTP-only session cookies from backend',
              'Live monthly growth and churn indicators',
              'Smooth transitions tuned for desktop and mobile',
            ].map((item) => (
              <div
                key={item}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </motion.aside>
      </div>
    </div>
  );
}
