'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth/auth-context';
import { Building2, User, Mail, ShieldCheck } from 'lucide-react';
import { AuthError, AuthField, AuthSubmit, PasswordField } from '@/components/auth/auth-ui';

export default function SignupPage() {
  const router = useRouter();
  const { signup } = useAuth();

  const [practiceName, setPracticeName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setIsSubmitting(true);
    try {
      await signup({ practiceName, firstName, lastName, email, password });
      router.push('/admin');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Signup failed';
      setError(message.length > 220 ? `${message.slice(0, 220)}…` : message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#f4f6fb]">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-[#96c8ff]/50 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-72 w-72 rounded-full bg-[#9be7c4]/40 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-lg items-center px-4 py-10">
        <section className="w-full rounded-3xl border border-white/70 bg-white/70 p-8 shadow-[0_20px_70px_rgba(15,23,42,0.08)] backdrop-blur-xl md:p-10">
          <div className="mb-8 flex items-center gap-3">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-[#1c2e53] to-[#4768a9] text-white">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.22em] text-slate-500">Get started</p>
              <h1 className="text-2xl font-semibold text-slate-900">Create your practice</h1>
            </div>
          </div>

          <p className="mb-6 text-sm text-slate-600">
            Sets up a new CareLoop practice and makes you its first administrator.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <AuthField
              id="practiceName"
              label="Practice name"
              placeholder="Bright Smile Dental"
              icon={Building2}
              value={practiceName}
              onChange={setPracticeName}
            />
            <div className="grid grid-cols-2 gap-3">
              <AuthField
                id="firstName"
                label="First name"
                placeholder="Jane"
                icon={User}
                value={firstName}
                onChange={setFirstName}
              />
              <AuthField
                id="lastName"
                label="Last name"
                placeholder="Doe"
                value={lastName}
                onChange={setLastName}
              />
            </div>
            <AuthField
              id="email"
              type="email"
              label="Work email"
              placeholder="jane@brightsmile.com"
              icon={Mail}
              value={email}
              onChange={setEmail}
            />
            <PasswordField
              label="Password"
              minLength={8}
              placeholder="At least 8 characters"
              value={password}
              onChange={setPassword}
            />
            {error && <AuthError>{error}</AuthError>}
            <AuthSubmit busy={isSubmitting} busyLabel="Creating your practice…">
              Create practice & admin account
            </AuthSubmit>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            Already have an account?{' '}
            <Link href="/login" className="font-medium text-[#2f4f89] hover:underline">
              Sign in
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
