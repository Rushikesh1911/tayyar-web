'use client';

import React from 'react';
import { IncidentStatus } from '@/types';

const STAGES = [
  { key: 'requested', label: 'Booked' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'acknowledged', label: 'Accepted' },
  { key: 'at_pickup', label: 'Pickup' },
  { key: 'enroute_hospital', label: 'To ER' },
  { key: 'arrived', label: 'Arrived' },
];

function stageIdx(status: IncidentStatus): number {
  switch (status) {
    case 'requested':
    case 'created':
    case 'matching':
    case 'pre_alerted':
      return 0;
    case 'assigned':
    case 'matched':
    case 'rerouted':
      return 1;
    case 'acknowledged':
      return 2;
    case 'at_pickup':
      return 3;
    case 'onboard':
    case 'enroute':
    case 'enroute_hospital':
      return 4;
    case 'arrived':
    case 'handover':
    case 'closed':
      return 5;
    default:
      return 0;
  }
}

export function RideProgressBar({ status }: { status: IncidentStatus }) {
  const active = stageIdx(status);
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1">
        {STAGES.map((s, i) => {
          const done = i < active || status === 'closed';
          const curr = i === active && status !== 'closed';
          return (
            <div key={s.key} className="flex-1 h-1 rounded-full bg-slate-700/80 overflow-hidden">
              {(done || curr) && (
                <div
                  className={`h-full w-full rounded-full ${
                    done ? 'bg-teal-500' : 'bg-teal-400 animate-pulse'
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-[9.5px] font-medium">
        {STAGES.map((s, i) => (
          <span
            key={s.key}
            className={
              i === active
                ? 'text-teal-300 font-bold'
                : i < active
                ? 'text-slate-300'
                : 'text-slate-500'
            }
          >
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
