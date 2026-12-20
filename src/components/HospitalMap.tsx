'use client';

import dynamic from 'next/dynamic';
import type { HospitalMapProps } from './HospitalMapInner';

const HospitalMapInner = dynamic(() => import('./HospitalMapInner'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[460px] rounded-2xl bg-[#0B0F14] border border-slate-800 flex items-center justify-center text-sm text-slate-500">
      Loading live Dombivli / Mumbai map…
    </div>
  ),
});

export function HospitalMap(props: HospitalMapProps) {
  return <HospitalMapInner {...props} />;
}
