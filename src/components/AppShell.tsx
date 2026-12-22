'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Building2,
  ClipboardList,
  Clock,
  CloudRain,
  FlaskConical,
  LogOut,
  Navigation,
  Settings,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { formatTimeHHMM } from '@/lib/format';
import { getHomeRouteForRole, signOutWeb } from '@/services/authService';
import { useAppStore } from '@/store/useAppStore';
import { UserRole } from '@/types';

const NAV: Array<{
  href: string;
  label: string;
  short: string;
  roles: UserRole[];
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { href: '/dispatch', label: 'Dispatcher Console', short: 'Dispatch', roles: ['dispatcher', 'admin'], icon: Navigation },
  { href: '/hospital', label: 'Hospital Pre-Alert', short: 'Hospital', roles: ['hospital', 'dispatcher', 'admin'], icon: Building2 },
  { href: '/history', label: 'Incident History', short: 'History', roles: ['dispatcher', 'hospital', 'admin'], icon: ClipboardList },
  { href: '/analytics', label: 'Analytics', short: 'Analytics', roles: ['dispatcher', 'admin'], icon: BarChart3 },
  { href: '/admin', label: 'Admin & Simulator', short: 'Admin', roles: ['admin'], icon: Settings },
];

export function AppShell({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const authReady = useAppStore((s) => s.authReady);
  const isOnline = useAppStore((s) => s.isOnline);
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt);
  const settings = useAppStore((s) => s.settings);
  const incidents = useAppStore((s) => s.incidents);
  const alerts = useAppStore((s) => s.alerts);
  const simRunning = useAppStore((s) => s.simulatorLocalRunning || s.settings.simulatorRunning);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      router.replace(getHomeRouteForRole(user.role));
    }
  }, [authReady, user, allowedRoles, router]);

  if (!authReady || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#090D12]">
        <div className="w-8 h-8 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const visibleNav = NAV.filter((n) => n.roles.includes(user.role));
  const pendingReqCount = incidents.filter((i) => i.status === 'requested').length;
  const pendingAlertCount = alerts.filter((a) => {
    if (a.status !== 'sent') return false;
    if (user.role === 'hospital' && user.hospitalId && a.hospitalId !== user.hospitalId) return false;
    const inc = incidents.find((i) => i.id === a.incidentId);
    if (inc && (inc.status === 'closed' || (inc.assignedHospitalId && inc.assignedHospitalId !== a.hospitalId))) {
      return false;
    }
    return true;
  }).length;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#0B0E11]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col shrink-0 bg-[#12161C] border-r border-slate-800/80">
        <div className="p-4 border-b border-slate-800/80 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-500 flex items-center justify-center relative">
            <Activity className="w-5 h-5 text-[#090D12] stroke-[2.5]" />
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red-500 border-2 border-[#10161F]" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-lg tracking-tight text-slate-100">Tayyar</span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/30">
                WEB
              </span>
            </div>
            <p className="text-[10px] text-slate-400">Dombivli • Kalyan • Mumbai</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {visibleNav.map((item) => {
            const active = pathname?.startsWith(item.href);
            const Icon = item.icon;
            const badge =
              item.href === '/dispatch'
                ? pendingReqCount
                : item.href === '/hospital'
                ? pendingAlertCount
                : 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? 'bg-teal-500/15 text-teal-300 border border-teal-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="flex-1 truncate">{item.label}</span>
                {badge > 0 && (
                  <span className="min-w-5 h-5 px-1.5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center animate-pulse">
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="px-4 py-3 border-t border-slate-800/80 space-y-1.5 text-[11px]">
          <div className="flex items-center gap-2 text-slate-400">
            {isOnline ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>{isOnline ? 'Realtime Connected' : 'Offline Mode'}</span>
          </div>
          {settings.monsoonMode && (
            <div className="flex items-center gap-2 text-sky-400 font-medium">
              <CloudRain className="w-3.5 h-3.5" /> Monsoon Penalties ON
            </div>
          )}
          {settings.peakHourMode && (
            <div className="flex items-center gap-2 text-amber-300 font-medium">
              <Clock className="w-3.5 h-3.5" /> Peak-Hour ×1.6 ON
            </div>
          )}
          {simRunning && (
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
              SIMULATOR ACTIVE
            </div>
          )}
        </div>

        <div className="p-3 border-t border-slate-800/80 flex items-center gap-2.5 bg-black/20">
          <div className="w-8 h-8 rounded-full bg-slate-800 border border-teal-500/40 flex items-center justify-center text-xs font-bold text-teal-300">
            {user.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-slate-100 truncate">{user.name}</p>
            <p className="text-[10px] uppercase tracking-wider text-teal-400 font-semibold">
              {user.role}
            </p>
          </div>
          <button
            onClick={async () => {
              await signOutWeb();
              router.replace('/login');
            }}
            className="p-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-400 hover:text-white"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 lg:pb-0">
        {!isOnline && (
          <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-1.5 text-center text-xs font-semibold text-amber-300">
            Offline — last synced {lastSyncedAt ? formatTimeHHMM(lastSyncedAt) : '--:--'}
          </div>
        )}
        <main className="flex-1 p-4 md:p-5 overflow-x-hidden">{children}</main>
        <footer className="border-t border-slate-800/80 bg-[#070A0F] px-4 py-1.5 flex items-center justify-center gap-2 text-[11px] text-slate-500">
          <FlaskConical className="w-3 h-3 text-amber-400" />
          <span>
            <strong className="text-amber-300">SIMULATED DATA</strong> — Live beds/specialists are simulated unless updated manually by Hospital Web. Project <code className="text-slate-300">{process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'firebase'}</code>.
          </span>
        </footer>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-[#10161F] border-t border-slate-800 flex justify-around py-2 px-1">
        {visibleNav.map((item) => {
          const active = pathname?.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-teal-300' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.short}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
