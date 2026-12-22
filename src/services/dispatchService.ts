'use client';

import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { CONDITIONS } from '@/constants/conditions';
import { db } from '@/lib/firebase';
import { generateId, generateTrackToken } from '@/lib/format';
import { serializeIncidentForFirestore } from '@/lib/firestoreGeo';
import { matchHospitals, passesHardFilter } from '@/lib/match';
import { fetchRoute, haversineDistanceKm, RouteResult } from '@/lib/routing';
import { useAppStore } from '@/store/useAppStore';
import {
  AgeBand,
  Condition,
  Incident,
  IncidentEvent,
  IncidentEventType,
  IncidentStatus,
  MatchCandidate,
  PickupLocation,
  PreAlert,
  PublicTrackingDoc,
  Severity,
} from '@/types';
import { updateAmbulanceDoc } from './firestoreService';

export async function computeTopCandidates(params: {
  condition: Condition;
  pickup: PickupLocation;
  excludedHospitalIds?: string[];
}): Promise<MatchCandidate[]> {
  const store = useAppStore.getState();
  const hospitals = store.getHospitalsWithCapacity();
  const excludedSet = new Set(params.excludedHospitalIds || []);

  const eligible = hospitals.filter(
    (e) => !excludedSet.has(e.hospital.id) && passesHardFilter(e, params.condition)
  );

  const closest = [...eligible]
    .sort(
      (a, b) =>
        haversineDistanceKm(params.pickup, { lat: a.hospital.lat, lng: a.hospital.lng }) -
        haversineDistanceKm(params.pickup, { lat: b.hospital.lat, lng: b.hospital.lng })
    )
    .slice(0, 8);

  const routesByHospitalId: Record<string, RouteResult> = {};
  await Promise.all(
    closest.map(async (e) => {
      routesByHospitalId[e.hospital.id] = await fetchRoute(params.pickup, {
        lat: e.hospital.lat,
        lng: e.hospital.lng,
      });
    })
  );

  return matchHospitals({
    condition: params.condition,
    pickup: params.pickup,
    hospitals,
    excludedHospitalIds: params.excludedHospitalIds,
    timeOfDayMode: store.settings.timeOfDayMode,
    monsoonMode: store.settings.monsoonMode,
    routesByHospitalId,
    now: Date.now(),
    topN: 3,
  });
}

async function logEvent(
  incidentId: string,
  type: IncidentEventType,
  actor: string,
  detail: string
) {
  const ev: IncidentEvent = { id: generateId('ev'), type, actor, detail, ts: Date.now() };
  useAppStore.getState().appendEventLocal(incidentId, ev);
  if (db) await setDoc(doc(db, 'incidents', incidentId, 'events', ev.id), ev);
}

async function syncPublicTracking(
  token: string,
  status: IncidentStatus,
  destinationHospitalName: string,
  etaSeconds: number
) {
  if (!db) return;
  const payload: PublicTrackingDoc = {
    status,
    destinationHospitalName,
    etaSeconds,
    updatedAt: Date.now(),
  };
  await setDoc(doc(db, 'publicTracking', token), payload);
}

/**
 * Dispatcher confirms dispatch (for EITHER an incoming Patient Mobile `requested`
 * incident OR a brand-new Dispatcher-created incident!).
 * Sends privacy-safe pre-alert to Hospital Web & pushes live assignment to Crew Mobile.
 */
export async function assignAndDispatch(params: {
  existingIncident?: Incident | null;
  condition: Condition;
  severity: Severity;
  ageBand: AgeBand;
  pickup: PickupLocation;
  selectedCandidate: MatchCandidate;
  allCandidates: MatchCandidate[];
  crewId: string;
}): Promise<Incident> {
  const store = useAppStore.getState();
  const actor = store.user?.name || 'Dispatcher';
  const now = Date.now();
  const amb = store.ambulances.find((a) => a.id === params.crewId);

  // Guard against double-dispatching a busy ambulance (live incidents OR ambulance doc status)
  const busyMission = store.incidents.find(
    (i) =>
      i.crewId === params.crewId &&
      i.status !== 'closed' &&
      i.status !== 'requested' &&
      i.id !== params.existingIncident?.id
  );
  if (busyMission) {
    throw new Error(`${amb?.callsign || params.crewId} is already assigned to ${busyMission.id}. Pick another unit.`);
  }
  if (amb && amb.status !== 'available' && amb.activeIncidentId !== params.existingIncident?.id) {
    throw new Error(`${amb.callsign} is currently marked "${amb.status}". Pick an available unit.`);
  }

  // Fetch Ambulance -> Patient route so Crew Mobile & Family Mobile draw BOTH legs immediately!
  const pickupRoute = amb
    ? await fetchRoute({ lat: amb.lat, lng: amb.lng }, params.pickup)
    : null;

  const isExisting = Boolean(params.existingIncident);
  const incidentId = params.existingIncident?.id || generateId('inc');
  const trackToken = params.existingIncident?.trackToken || generateTrackToken();

  const closest = [...store.getHospitalsWithCapacity()].sort(
    (a, b) =>
      haversineDistanceKm(params.pickup, { lat: a.hospital.lat, lng: a.hospital.lng }) -
      haversineDistanceKm(params.pickup, { lat: b.hospital.lat, lng: b.hospital.lng })
  )[0];

  const incident: Incident = {
    ...(params.existingIncident || {}),
    id: incidentId,
    condition: params.condition,
    severity: params.severity,
    ageBand: params.ageBand,
    pickup: params.pickup,
    status: 'assigned',
    assignedHospitalId: params.selectedCandidate.hospitalId,
    assignedHospitalName: params.selectedCandidate.hospitalName,
    excludedHospitalIds: params.existingIncident?.excludedHospitalIds || [],
    candidates: params.allCandidates,
    crewId: params.crewId,
    etaSeconds: params.selectedCandidate.etaSeconds,
    pickupEtaSeconds: pickupRoute?.durationSeconds || 180,
    routeGeoJson: params.selectedCandidate.routeGeoJson,
    pickupRouteGeoJson: pickupRoute?.geoJson || null,
    trackToken,
    createdAt: params.existingIncident?.createdAt || now,
    updatedAt: now,
    createdBy: params.existingIncident?.createdBy || actor,
    rerouteCount: params.existingIncident?.rerouteCount || 0,
    hospitalAlertStatus: 'sent',
    redirectionAvoided: Boolean(closest && closest.hospital.id !== params.selectedCandidate.hospitalId),
  };

  store.upsertIncident(incident);
  if (db) await setDoc(doc(db, 'incidents', incidentId), serializeIncidentForFirestore(incident));

  // Privacy-safe pre-alert (NO patient name or phone!)
  const alert: PreAlert = {
    id: generateId('alert'),
    hospitalId: params.selectedCandidate.hospitalId,
    incidentId,
    condition: params.condition,
    severity: params.severity,
    ageBand: params.ageBand,
    etaSeconds: params.selectedCandidate.etaSeconds,
    requiredTeam: CONDITIONS[params.condition].requiredTeam,
    status: 'sent',
    ts: now,
  };
  store.upsertAlert(alert);
  if (db) await setDoc(doc(db, 'alerts', alert.id), alert);

  await updateAmbulanceDoc(params.crewId, {
    status: 'dispatched',
    activeIncidentId: incidentId,
    updatedAt: now,
  });

  await syncPublicTracking(
    trackToken,
    'assigned',
    params.selectedCandidate.hospitalName,
    params.selectedCandidate.etaSeconds
  );

  if (!isExisting) {
    await logEvent(
      incidentId,
      'requested',
      actor,
      `Dispatcher logged ${CONDITIONS[params.condition].label} (S${params.severity}, ${params.ageBand}) at ${params.pickup.label}`
    );
  }
  await logEvent(
    incidentId,
    'assigned',
    actor,
    `Assigned ${amb?.callsign || params.crewId} → ${params.selectedCandidate.hospitalName} (score ${params.selectedCandidate.scores.total})`
  );
  await logEvent(
    incidentId,
    'alert_sent',
    'Tayyar Engine',
    `Pre-alert sent to ${params.selectedCandidate.hospitalName} (zero patient PII)`
  );

  store.addToast({
    type: 'success',
    title: 'Dispatched live!',
    detail: `${amb?.callsign || params.crewId} & ${params.selectedCandidate.hospitalName} notified.`,
  });

  return incident;
}

export async function acceptPreAlert(alert: PreAlert): Promise<void> {
  const store = useAppStore.getState();
  const inc = store.incidents.find((i) => i.id === alert.incidentId);
  if (inc && (inc.status === 'closed' || (inc.assignedHospitalId && inc.assignedHospitalId !== alert.hospitalId))) {
    throw new Error('This pre-alert is no longer active (incident was closed or rerouted).');
  }
  const actor = store.user?.name || 'Hospital Desk';
  const now = Date.now();
  store.upsertAlert({ ...alert, status: 'accepted', respondedAt: now });
  if (db) await updateDoc(doc(db, 'alerts', alert.id), { status: 'accepted', respondedAt: now });

  // Propagate ER acceptance onto the incident doc so Crew Mobile & Family Mobile see it immediately!
  if (inc) {
    const updInc: Incident = { ...inc, hospitalAlertStatus: 'accepted', hospitalAckAt: now, updatedAt: now };
    store.upsertIncident(updInc);
    if (db) {
      await updateDoc(doc(db, 'incidents', inc.id), {
        hospitalAlertStatus: 'accepted',
        hospitalAckAt: now,
        updatedAt: now,
      });
    }
  }

  await logEvent(alert.incidentId, 'alert_accepted', actor, 'Hospital accepted pre-alert — receiving team ready');
  store.addToast({ type: 'success', title: 'Pre-alert accepted' });
}

export async function declinePreAlertAndReroute(alert: PreAlert, reason: string): Promise<void> {
  const store = useAppStore.getState();
  const actor = store.user?.name || 'Hospital Desk';
  const now = Date.now();

  store.upsertAlert({ ...alert, status: 'declined', respondedAt: now, declineReason: reason });
  if (db) {
    await updateDoc(doc(db, 'alerts', alert.id), {
      status: 'declined',
      respondedAt: now,
      declineReason: reason,
    });
  }

  const incident = store.incidents.find((i) => i.id === alert.incidentId);
  if (!incident) return;

  await logEvent(incident.id, 'alert_declined', actor, reason);
  const excludedHospitalIds = Array.from(new Set([...(incident.excludedHospitalIds || []), alert.hospitalId]));

  // Recompute from live ambulance GPS if patient is already onboard/en route
  const amb = incident.crewId ? store.ambulances.find((a) => a.id === incident.crewId) : null;
  const origin: PickupLocation =
    amb && ['onboard', 'enroute_hospital', 'arrived'].includes(incident.status)
      ? { lat: amb.lat, lng: amb.lng, label: `Ambulance (${amb.callsign})` }
      : incident.pickup;

  const next = await computeTopCandidates({
    condition: incident.condition,
    pickup: origin,
    excludedHospitalIds,
  });

  if (next.length === 0) {
    const upd: Incident = {
      ...incident,
      status: 'declined',
      assignedHospitalId: null,
      assignedHospitalName: 'Reassigning...',
      excludedHospitalIds,
      candidates: [],
      updatedAt: now,
    };
    store.upsertIncident(upd);
    if (db) await setDoc(doc(db, 'incidents', incident.id), serializeIncidentForFirestore(upd));
    await syncPublicTracking(incident.trackToken, 'declined', 'Reassigning hospital...', incident.etaSeconds);
    return;
  }

  const best = next[0];
  const oldHospName = store.hospitals.find((h) => h.id === alert.hospitalId)?.shortName || alert.hospitalId;
  // Preserve operational step if crew is already onboard/en route/at pickup!
  const keptStatus: IncidentStatus = ['onboard', 'enroute_hospital', 'arrived', 'at_pickup', 'acknowledged'].includes(
    incident.status
  )
    ? incident.status
    : 'rerouted';

  const upd: Incident = {
    ...incident,
    status: keptStatus,
    assignedHospitalId: best.hospitalId,
    assignedHospitalName: best.hospitalName,
    excludedHospitalIds,
    candidates: next,
    etaSeconds: best.etaSeconds,
    routeGeoJson: best.routeGeoJson,
    ...(amb && ['onboard', 'enroute_hospital', 'arrived'].includes(incident.status)
      ? { pickupRouteGeoJson: null, pickupEtaSeconds: 0 }
      : {}),
    updatedAt: now,
    rerouteCount: (incident.rerouteCount || 0) + 1,
    reroutedFromHospital: oldHospName,
    hospitalAlertStatus: 'sent',
    redirectionAvoided: true,
  };
  store.upsertIncident(upd);
  if (db) await setDoc(doc(db, 'incidents', incident.id), serializeIncidentForFirestore(upd));

  const newAlert: PreAlert = {
    id: generateId('alert'),
    hospitalId: best.hospitalId,
    incidentId: incident.id,
    condition: incident.condition,
    severity: incident.severity,
    ageBand: incident.ageBand,
    etaSeconds: best.etaSeconds,
    requiredTeam: CONDITIONS[incident.condition].requiredTeam,
    status: 'sent',
    ts: now,
  };
  store.upsertAlert(newAlert);
  if (db) await setDoc(doc(db, 'alerts', newAlert.id), newAlert);
  await syncPublicTracking(incident.trackToken, 'rerouted', best.hospitalName, best.etaSeconds);
  await logEvent(incident.id, 'rerouted', 'Tayyar Engine', `Auto-rerouted → ${best.hospitalName}`);

  store.addToast({ type: 'warning', title: 'Rerouted live', detail: `New destination: ${best.hospitalName}` });
}

export async function confirmHospitalHandover(incident: Incident): Promise<void> {
  if (incident.status !== 'arrived') {
    throw new Error('Handover can only be confirmed after crew marks Arrived at Hospital.');
  }
  const store = useAppStore.getState();
  const actor = store.user?.name || 'Hospital Desk';
  const now = Date.now();
  const upd: Incident = { ...incident, status: 'handover', handoverAt: now, updatedAt: now };
  store.upsertIncident(upd);
  if (db) await setDoc(doc(db, 'incidents', incident.id), serializeIncidentForFirestore(upd));
  // Anchor ambulance resting position at the hospital where it handed over
  if (incident.crewId && incident.assignedHospitalId) {
    const destHosp = store.hospitals.find((h) => h.id === incident.assignedHospitalId);
    if (destHosp) {
      await updateAmbulanceDoc(incident.crewId, {
        status: 'at_hospital',
        lat: destHosp.lat,
        lng: destHosp.lng,
        area: destHosp.shortName,
        updatedAt: now,
      });
    }
  }
  await syncPublicTracking(incident.trackToken, 'handover', incident.assignedHospitalName || 'Hospital', 0);
  await logEvent(incident.id, 'handover', actor, 'Hospital confirmed patient arrival & handover');
  store.addToast({ type: 'success', title: 'Handover confirmed' });
}

/**
 * Allows Dispatcher to swap the assigned ambulance unit mid-mission.
 */
export async function swapAmbulanceUnit(incident: Incident, newCrewId: string): Promise<void> {
  const store = useAppStore.getState();
  const oldCrewId = incident.crewId;
  if (oldCrewId === newCrewId) return;

  const newAmb = store.ambulances.find((a) => a.id === newCrewId);
  if (!newAmb) throw new Error('Selected unit not found.');
  if (newAmb.status !== 'available') {
    throw new Error(`${newAmb.callsign} is not available.`);
  }

  const now = Date.now();
  const pickupRoute = await fetchRoute({ lat: newAmb.lat, lng: newAmb.lng }, incident.pickup);
  const upd: Incident = {
    ...incident,
    crewId: newCrewId,
    pickupEtaSeconds: pickupRoute.durationSeconds,
    pickupRouteGeoJson: pickupRoute.geoJson,
    updatedAt: now,
  };
  store.upsertIncident(upd);
  if (db) await setDoc(doc(db, 'incidents', incident.id), serializeIncidentForFirestore(upd));

  if (oldCrewId) {
    await updateAmbulanceDoc(oldCrewId, { status: 'available', activeIncidentId: null, updatedAt: now });
  }
  await updateAmbulanceDoc(newCrewId, { status: 'dispatched', activeIncidentId: incident.id, updatedAt: now });
  await logEvent(
    incident.id,
    'assigned',
    store.user?.name || 'Dispatcher',
    `Swapped ambulance unit ${oldCrewId || 'none'} → ${newAmb.callsign}`
  );
  store.addToast({ type: 'info', title: 'Unit reassigned', detail: `${newAmb.callsign} dispatched.` });
}

export async function closeIncident(incident: Incident): Promise<void> {
  const store = useAppStore.getState();
  const actor = store.user?.name || 'Dispatcher';
  const now = Date.now();
  const upd: Incident = { ...incident, status: 'closed', closedAt: now, updatedAt: now };
  store.upsertIncident(upd);
  if (db) await setDoc(doc(db, 'incidents', incident.id), serializeIncidentForFirestore(upd));

  // Close all still-pending alerts for this incident so Hospital desks never show ghost cards
  const staleAlerts = store.alerts.filter((a) => a.incidentId === incident.id && a.status === 'sent');
  for (const a of staleAlerts) {
    store.upsertAlert({ ...a, status: 'declined', respondedAt: now, declineReason: 'Incident closed' });
    if (db) {
      await updateDoc(doc(db, 'alerts', a.id), {
        status: 'declined',
        respondedAt: now,
        declineReason: 'Incident closed',
      }).catch(() => {});
    }
  }

  if (incident.crewId) {
    const amb = store.ambulances.find((a) => a.id === incident.crewId);
    if (!amb?.activeIncidentId || amb.activeIncidentId === incident.id) {
      const destHosp = incident.assignedHospitalId
        ? store.hospitals.find((h) => h.id === incident.assignedHospitalId)
        : null;
      await updateAmbulanceDoc(incident.crewId, {
        status: 'available',
        activeIncidentId: null,
        updatedAt: now,
        ...(destHosp ? { lat: destHosp.lat, lng: destHosp.lng, area: destHosp.shortName } : {}),
      });
    }
  }
  await syncPublicTracking(incident.trackToken, 'closed', incident.assignedHospitalName || 'Hospital', 0);
  await logEvent(incident.id, 'closed', actor, 'Incident closed & archived');
  store.addToast({ type: 'info', title: 'Incident closed' });
}
