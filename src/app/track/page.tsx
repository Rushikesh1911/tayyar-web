'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Building2, Clock, ShieldCheck } from 'lucide-react';
import { formatEta, formatTimeHHMM, getStatusMeta } from '@/lib/format';
import { subscribePublicTracking } from '@/services/firestoreService';
import { PublicTrackingDoc } from '@/types';

function TrackContent() {
  const params = useSearchParams();
  const token = params.get('t') || '';
  const ref = params.get('id') || '';
  const [data, setData] = useState<PublicTrackingDoc | null>(null);
  const [loading, setLoading] = useState(Boolean(token));

  useEffect(() => {
    if (!token) return;
    return subscribePublicTracking(token, (d) => {
      setData(d);
      setLoading(false);
    });
  }, [token]);

  const meta = data ? getStatusMeta(data.status) : null;

  return (
    <div className="min-h-screen flex items-center justify-center p-5 bg-[#090D12]">
      <div className="w-full max-w-md bg-[#10161F] border border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-xl text-slate-100">Tayyar</span>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/30">
            FAMILY VIEW
          </span>
        </div>

        {loading ? (
          <p className="text-sm text-slate-400 text-center py-8">Loading live status…</p>
        ) : !data ? (
          <p className="text-sm text-red-300 text-center py-8">
            Tracking link invalid or expired.
          </p>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="text-[10px] font-bold tracking-wider uppercase text-slate-500">Status</p>
              <span className={`inline-flex items-center gap-1.5 mt-1 text-xs font-bold px-2.5 py-1 rounded-full border ${meta?.className}`}>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: meta?.dot }} />
                {meta?.label.toUpperCase()}
              </span>
            </div>
            <div>
              <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase text-slate-500">
                <Building2 className="w-3.5 h-3.5 text-teal-400" /> Destination Hospital
              </p>
              <p className="text-2xl font-bold text-slate-100 mt-1">{data.destinationHospitalName}</p>
            </div>
            <div className="bg-[#141C27] border border-teal-500/35 rounded-xl p-4 flex items-center gap-3.5">
              <Clock className="w-6 h-6 text-teal-400" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Estimated Arrival</p>
                <p className="text-3xl font-bold text-teal-300">
                  {['arrived', 'handover', 'closed'].includes(data.status) ? 'Arrived' : formatEta(data.etaSeconds)}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Updated {formatTimeHHMM(data.updatedAt)} {ref ? `• Ref ${ref}` : ''}
            </p>
          </div>
        )}

        <div className="flex items-center gap-2 pt-3 border-t border-slate-800 text-[11px] text-slate-500">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          Privacy protected: shows only status, destination hospital, and ETA.
        </div>
      </div>
    </div>
  );
}

export default function TrackPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#090D12]" />}>
      <TrackContent />
    </Suspense>
  );
}
