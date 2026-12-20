'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  Building2,
  Lock,
  Mail,
  Navigation,
  Settings,
  Smartphone,
} from 'lucide-react';
import {
  getHomeRouteForRole,
  quickWebDemoLogin,
  signInWeb,
  WEB_DEMO_ACCOUNTS,
} from '@/services/authService';
import { useAppStore } from '@/store/useAppStore';

const ROLE_ICON = {
  dispatcher: Navigation,
  hospital: Building2,
  admin: Settings,
} as const;

export default function LoginPage() {
  const router = useRouter();
  const addToast = useAppStore((s) => s.addToast);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [quickRole, setQuickRole] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const profile = await signInWeb(email, password);
      router.replace(getHomeRouteForRole(profile.role));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      setError(msg);
      addToast({ type: 'error', title: 'Login failed', detail: msg });
    } finally {
      setLoading(false);
    }
  };

  const handleQuick = async (role: 'dispatcher' | 'hospital' | 'admin') => {
    setError(null);
    setQuickRole(role);
    try {
      const profile = await quickWebDemoLogin(role);
      addToast({ type: 'success', title: `Signed in as ${profile.name}`, detail: profile.role.toUpperCase() });
      router.replace(getHomeRouteForRole(profile.role));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Demo login failed.';
      setError(msg);
      addToast({ type: 'error', title: 'Demo login failed', detail: msg });
    } finally {
      setQuickRole(null);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-5 bg-[#090D12] relative overflow-hidden">
      <div className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-teal-500/10 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-red-500/10 blur-3xl pointer-events-none" />

      <div className="w-full max-w-lg bg-[#10161F] border border-slate-800 rounded-2xl p-7 space-y-6 relative z-10 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-teal-500 flex items-center justify-center relative">
            <Activity className="w-6 h-6 text-[#090D12] stroke-[2.5]" />
            <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-red-500 border-2 border-[#10161F]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-100">Tayyar Control Room</h1>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/30">
                WEB
              </span>
            </div>
            <p className="text-xs text-slate-400">Not the nearest hospital. The ready one.</p>
          </div>
        </div>

        {/* Quick demo logins for Web roles */}
        <div className="bg-[#141C27] border border-slate-800 rounded-xl p-4 space-y-2.5">
          <p className="text-[11px] font-bold tracking-wider uppercase text-teal-400">
            Quick Demo Login (Live Firebase: tayyar-79d5b)
          </p>
          <div className="space-y-2">
            {WEB_DEMO_ACCOUNTS.map((acc) => {
              const Icon = ROLE_ICON[acc.role as 'dispatcher' | 'hospital' | 'admin'];
              const busy = quickRole === acc.role;
              return (
                <button
                  key={acc.role}
                  onClick={() => handleQuick(acc.role as 'dispatcher' | 'hospital' | 'admin')}
                  disabled={quickRole !== null || loading}
                  className="w-full flex items-center gap-3 bg-[#10161F] hover:bg-[#1A2433] border border-slate-700/80 hover:border-teal-500/50 rounded-xl px-3.5 py-2.5 text-left transition cursor-pointer disabled:opacity-60"
                >
                  <div className="w-9 h-9 rounded-lg bg-teal-500/15 border border-teal-500/30 flex items-center justify-center">
                    <Icon className="w-4 h-4 text-teal-300" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-100">{acc.label}</p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {acc.email} • {acc.description}
                    </p>
                  </div>
                  {busy ? (
                    <div className="w-4 h-4 border-2 border-teal-400 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <ArrowRight className="w-4 h-4 text-slate-500" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Email / Password form */}
        <form onSubmit={handleLogin} className="space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">Email</label>
            <div className="flex items-center gap-2 bg-[#141C27] border border-slate-700 rounded-xl px-3 h-11">
              <Mail className="w-4 h-4 text-slate-500" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="dispatcher@tayyar.demo"
                className="flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-600"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">Password</label>
            <div className="flex items-center gap-2 bg-[#141C27] border border-slate-700 rounded-xl px-3 h-11">
              <Lock className="w-4 h-4 text-slate-500" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-600"
              />
            </div>
          </div>
          {error && (
            <p className="text-xs text-red-300 bg-red-500/15 border border-red-500/40 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl bg-teal-500 hover:bg-teal-400 text-[#090D12] font-bold text-sm transition cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        <div className="flex items-start gap-2 pt-3 border-t border-slate-800 text-[11px] text-slate-500">
          <Smartphone className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
          <span>
            <strong className="text-slate-300">Patient / Family</strong> and{' '}
            <strong className="text-slate-300">Ambulance Crew</strong> use the{' '}
            <strong>Tayyar Mobile app</strong> (Phone + Demo OTP <code className="text-teal-300">1234</code>), synced live with this portal via <code className="text-slate-300">tayyar-79d5b</code>.
          </span>
        </div>
      </div>
    </div>
  );
}
