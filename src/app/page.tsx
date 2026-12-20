'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getHomeRouteForRole } from '@/services/authService';
import { useAppStore } from '@/store/useAppStore';

export default function HomePage() {
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const authReady = useAppStore((s) => s.authReady);

  useEffect(() => {
    if (!authReady) return;
    router.replace(user ? getHomeRouteForRole(user.role) : '/login');
  }, [authReady, user, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#090D12]">
      <div className="w-8 h-8 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}
