'use client';

import { useAppStore } from '@/store/useAppStore';
import { BloodGroup, HospitalCapacity } from '@/types';
import { updateGlobalSettings, updateHospitalCapacity } from './firestoreService';

let simTimer: ReturnType<typeof setInterval> | null = null;
const drift = (v: number, d: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v + Math.floor(Math.random() * (d * 2 + 1)) - d));

export async function runSimulationTick(): Promise<void> {
  const store = useAppStore.getState();
  const now = Date.now();
  const tasks: Promise<void>[] = [];

  for (const h of store.hospitals) {
    if (h.feedStatus === 'none') continue;
    const prev = store.capacities[h.id];
    if (!prev) continue;
    if (prev.source === 'manual' && now - prev.updatedAt < 60_000) continue;

    const nextBlood = { ...prev.bloodByGroup };
    (Object.keys(nextBlood) as BloodGroup[]).forEach((bg) => {
      nextBlood[bg] = drift(prev.bloodByGroup[bg] ?? 2, 1, 0, bg.includes('-') ? 8 : 20);
    });

    const has = (c: string) => h.capabilities.includes(c as never);
    const nextCap: HospitalCapacity = {
      icuFree: drift(prev.icuFree, 1, 0, 14),
      ventFree: drift(prev.ventFree, 1, 0, 12),
      erLoad: drift(prev.erLoad, 7, 15, 98),
      bloodByGroup: nextBlood,
      specialists: {
        cardiologist: has('cathlab') ? drift(prev.specialists.cardiologist, 1, 0, 4) : 0,
        neurosurgeon: has('CT') ? drift(prev.specialists.neurosurgeon, 1, 0, 4) : 0,
        trauma: has('trauma') ? drift(prev.specialists.trauma, 1, 0, 5) : 0,
        obstetric: has('obstetric') ? drift(prev.specialists.obstetric, 1, 0, 4) : 0,
      },
      updatedAt: now,
      source: 'simulated',
    };
    tasks.push(updateHospitalCapacity(h.id, nextCap));
  }

  await Promise.allSettled(tasks);
  await updateGlobalSettings({ lastSimulatedAt: now });
}

export function startSimulator(): void {
  if (simTimer) return;
  useAppStore.getState().setSimulatorLocalRunning(true);
  updateGlobalSettings({ simulatorRunning: true }).catch(() => {});
  runSimulationTick().catch(() => {});
  simTimer = setInterval(() => runSimulationTick().catch(() => {}), 15_000);
}

export function stopSimulator(): void {
  if (simTimer) {
    clearInterval(simTimer);
    simTimer = null;
  }
  useAppStore.getState().setSimulatorLocalRunning(false);
  updateGlobalSettings({ simulatorRunning: false }).catch(() => {});
}
