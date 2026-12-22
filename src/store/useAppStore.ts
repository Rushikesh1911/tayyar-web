'use client';

import { create } from 'zustand';
import {
  Ambulance,
  GlobalSettings,
  Hospital,
  HospitalCapacity,
  HospitalWithCapacity,
  Incident,
  IncidentEvent,
  PreAlert,
  ToastMessage,
  UserProfile,
} from '@/types';

interface AppState {
  user: UserProfile | null;
  authReady: boolean;
  hospitals: Hospital[];
  capacities: Record<string, HospitalCapacity>;
  ambulances: Ambulance[];
  incidents: Incident[];
  eventsByIncident: Record<string, IncidentEvent[]>;
  alerts: PreAlert[];
  usersList: UserProfile[];
  settings: GlobalSettings;
  dataLoading: boolean;
  incidentsLoaded: boolean;
  isOnline: boolean;
  lastSyncedAt: number | null;
  simulatorLocalRunning: boolean;
  toasts: ToastMessage[];

  setUser: (user: UserProfile | null) => void;
  setAuthReady: (ready: boolean) => void;
  setHospitals: (hospitals: Hospital[]) => void;
  setCapacity: (hospitalId: string, cap: HospitalCapacity) => void;
  setAmbulances: (ambs: Ambulance[]) => void;
  setIncidents: (incidents: Incident[]) => void;
  upsertIncident: (incident: Incident) => void;
  setEventsForIncident: (incidentId: string, events: IncidentEvent[]) => void;
  appendEventLocal: (incidentId: string, event: IncidentEvent) => void;
  setAlerts: (alerts: PreAlert[]) => void;
  upsertAlert: (alert: PreAlert) => void;
  setUsersList: (users: UserProfile[]) => void;
  setSettings: (settings: GlobalSettings) => void;
  setDataLoading: (loading: boolean) => void;
  setIncidentsLoaded: (loaded: boolean) => void;
  setOnline: (online: boolean) => void;
  touchSynced: () => void;
  setSimulatorLocalRunning: (running: boolean) => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  getHospitalsWithCapacity: () => HospitalWithCapacity[];
}

export const useAppStore = create<AppState>((set, get) => ({
  user: null,
  authReady: false,
  hospitals: [],
  capacities: {},
  ambulances: [],
  incidents: [],
  eventsByIncident: {},
  alerts: [],
  usersList: [],
  settings: {
    monsoonMode: false,
    peakHourMode: false,
    timeOfDayMode: 'normal',
    simulatorRunning: false,
    lastSimulatedAt: null,
  },
  dataLoading: false,
  incidentsLoaded: false,
  isOnline: true,
  lastSyncedAt: null,
  simulatorLocalRunning: false,
  toasts: [],

  setUser: (user) => set({ user }),
  setAuthReady: (authReady) => set({ authReady }),
  setHospitals: (hospitals) => set({ hospitals }),
  setCapacity: (hospitalId, cap) =>
    set((s) => ({ capacities: { ...s.capacities, [hospitalId]: cap } })),
  setAmbulances: (ambulances) => set({ ambulances }),
  setIncidents: (incidents) => set({ incidents }),
  upsertIncident: (incident) =>
    set((s) => {
      const exists = s.incidents.some((i) => i.id === incident.id);
      const next = exists
        ? s.incidents.map((i) => (i.id === incident.id ? incident : i))
        : [incident, ...s.incidents];
      next.sort((a, b) => b.createdAt - a.createdAt);
      return { incidents: next };
    }),
  setEventsForIncident: (incidentId, events) =>
    set((s) => ({
      eventsByIncident: {
        ...s.eventsByIncident,
        [incidentId]: [...events].sort((a, b) => a.ts - b.ts),
      },
    })),
  appendEventLocal: (incidentId, event) =>
    set((s) => ({
      eventsByIncident: {
        ...s.eventsByIncident,
        [incidentId]: [...(s.eventsByIncident[incidentId] || []), event].sort(
          (a, b) => a.ts - b.ts
        ),
      },
    })),
  setAlerts: (alerts) => set({ alerts }),
  upsertAlert: (alert) =>
    set((s) => {
      const exists = s.alerts.some((a) => a.id === alert.id);
      const next = exists
        ? s.alerts.map((a) => (a.id === alert.id ? alert : a))
        : [alert, ...s.alerts];
      next.sort((a, b) => b.ts - a.ts);
      return { alerts: next };
    }),
  setUsersList: (usersList) => set({ usersList }),
  setSettings: (settings) => set({ settings }),
  setDataLoading: (dataLoading) => set({ dataLoading }),
  setIncidentsLoaded: (incidentsLoaded) => set({ incidentsLoaded }),
  setOnline: (isOnline) => set({ isOnline }),
  touchSynced: () => set({ lastSyncedAt: Date.now() }),
  setSimulatorLocalRunning: (simulatorLocalRunning) => set({ simulatorLocalRunning }),
  addToast: (toast) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    setTimeout(() => get().dismissToast(id), 4500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  getHospitalsWithCapacity: () => {
    const { hospitals, capacities } = get();
    return hospitals
      .filter((h) => Boolean(capacities[h.id]))
      .map((h) => ({ hospital: h, capacity: capacities[h.id] }));
  },
}));
