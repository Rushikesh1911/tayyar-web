'use client';

import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { deserializeIncidentFromFirestore } from '@/lib/firestoreGeo';
import { useAppStore } from '@/store/useAppStore';
import {
  Ambulance,
  GlobalSettings,
  Hospital,
  HospitalCapacity,
  Incident,
  IncidentEvent,
  PreAlert,
  PublicTrackingDoc,
  UserProfile,
} from '@/types';

export function startRealtimeSubscriptions(user: UserProfile): () => void {
  if (!db) return () => {};
  const fs = db;
  const store = useAppStore.getState();
  store.setDataLoading(true);

  const unsubs: Array<() => void> = [];
  const capUnsubs = new Map<string, () => void>();
  const touch = () => useAppStore.getState().touchSynced();
  const onErr = (label: string) => (err: unknown) => {
    useAppStore.getState().addToast({
      type: 'error',
      title: `${label} sync error`,
      detail: err instanceof Error ? err.message : String(err),
    });
  };

  unsubs.push(
    onSnapshot(
      collection(fs, 'hospitals'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Hospital, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        useAppStore.getState().setHospitals(list);
        useAppStore.getState().setDataLoading(false);
        touch();

        for (const h of list) {
          if (!capUnsubs.has(h.id)) {
            capUnsubs.set(
              h.id,
              onSnapshot(
                doc(fs, 'hospitals', h.id, 'capacity', 'current'),
                (cs) => {
                  if (cs.exists()) {
                    useAppStore.getState().setCapacity(h.id, cs.data() as HospitalCapacity);
                    touch();
                  }
                },
                () => {}
              )
            );
          }
        }
      },
      onErr('Hospitals')
    )
  );

  unsubs.push(
    onSnapshot(
      collection(fs, 'ambulances'),
      (snap) => {
        useAppStore.getState().setAmbulances(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Ambulance, 'id'>) }))
        );
        touch();
      },
      onErr('Ambulances')
    )
  );

  unsubs.push(
    onSnapshot(
      doc(fs, 'settings', 'global'),
      (snap) => {
        if (snap.exists()) {
          useAppStore.getState().setSettings(snap.data() as GlobalSettings);
          touch();
        }
      },
      () => {}
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(fs, 'incidents'), orderBy('createdAt', 'desc')),
      (snap) => {
        useAppStore.getState().setIncidents(
          snap.docs.map((d) =>
            deserializeIncidentFromFirestore(d.id, d.data() as Record<string, unknown>)
          )
        );
        useAppStore.getState().setIncidentsLoaded(true);
        touch();
      },
      onErr('Incidents')
    )
  );

  const alertsQ =
    user.role === 'hospital' && user.hospitalId
      ? query(
          collection(fs, 'alerts'),
          where('hospitalId', '==', user.hospitalId),
          orderBy('ts', 'desc')
        )
      : query(collection(fs, 'alerts'), orderBy('ts', 'desc'));

  unsubs.push(
    onSnapshot(
      alertsQ,
      (snap) => {
        useAppStore.getState().setAlerts(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PreAlert, 'id'>) }))
        );
        touch();
      },
      onErr('Alerts')
    )
  );

  if (user.role === 'admin' || user.role === 'dispatcher') {
    unsubs.push(
      onSnapshot(
        collection(fs, 'users'),
        (snap) => {
          useAppStore.getState().setUsersList(
            snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<UserProfile, 'uid'>) }))
          );
        },
        () => {}
      )
    );
  }

  return () => {
    unsubs.forEach((f) => f());
    capUnsubs.forEach((f) => f());
    capUnsubs.clear();
  };
}

export function subscribeIncidentEvents(incidentId: string): () => void {
  if (!db) return () => {};
  return onSnapshot(
    query(collection(db, 'incidents', incidentId, 'events'), orderBy('ts', 'asc')),
    (snap) => {
      useAppStore.getState().setEventsForIncident(
        incidentId,
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<IncidentEvent, 'id'>) }))
      );
    },
    () => {}
  );
}

export function subscribePublicTracking(
  trackToken: string,
  onData: (doc: PublicTrackingDoc | null) => void
): () => void {
  if (!db) return () => {};
  return onSnapshot(doc(db, 'publicTracking', trackToken), (snap) => {
    onData(snap.exists() ? (snap.data() as PublicTrackingDoc) : null);
  });
}

export async function updateHospitalCapacity(hospitalId: string, cap: HospitalCapacity): Promise<void> {
  useAppStore.getState().setCapacity(hospitalId, cap);
  if (!db) return;
  await setDoc(doc(db, 'hospitals', hospitalId, 'capacity', 'current'), cap);
}

export async function updateGlobalSettings(patch: Partial<GlobalSettings>): Promise<void> {
  const s = useAppStore.getState().settings;
  const next: GlobalSettings = {
    ...s,
    ...patch,
    ...(patch.peakHourMode !== undefined ? { timeOfDayMode: patch.peakHourMode ? 'peak' : 'normal' } : {}),
  };
  useAppStore.getState().setSettings(next);
  if (!db) return;
  await setDoc(doc(db, 'settings', 'global'), next, { merge: true });
}

export async function updateAmbulanceDoc(ambId: string, patch: Partial<Ambulance>): Promise<void> {
  if (!db) return;
  await updateDoc(doc(db, 'ambulances', ambId), patch);
}
