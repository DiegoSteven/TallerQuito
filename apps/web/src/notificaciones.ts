import { api } from './api';

const soportadas = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export type EstadoNotificaciones = 'NO_SOPORTADAS' | 'BLOQUEADAS' | 'INACTIVAS' | 'ACTIVAS';

const suscripcionActual = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;

function guardar(s: PushSubscription) {
  const { p256dh, auth } = s.toJSON().keys ?? {};
  return api('/avisos/suscripcion', { method: 'POST', body: JSON.stringify({ endpoint: s.endpoint, p256dh, auth }) });
}

/** Estado en ESTE equipo. Si ya estaban activas, lo confirma con el servidor (p. ej. si entró otra persona). */
export async function estadoNotificaciones(): Promise<EstadoNotificaciones> {
  if (!soportadas()) return 'NO_SOPORTADAS';
  if (Notification.permission === 'denied') return 'BLOQUEADAS';
  const s = await suscripcionActual();
  if (!s) return 'INACTIVAS';
  await guardar(s);
  return 'ACTIVAS';
}

/** Hay que llamarla desde un clic: el navegador no deja pedir el permiso de otra forma. */
export async function activarNotificaciones(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('El navegador no dio permiso para mostrar notificaciones.');
  await navigator.serviceWorker.register('/sw.js');
  const registro = await navigator.serviceWorker.ready;
  await (await registro.pushManager.getSubscription())?.unsubscribe();

  const { clave } = await api<{ clave: string }>('/avisos/clave');
  const bytes = Uint8Array.from(atob(clave.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const s = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  try {
    await guardar(s);
    await api('/avisos/prueba', { method: 'POST', body: JSON.stringify({ endpoint: s.endpoint }) });
  } catch (e) {
    await s.unsubscribe();
    throw e;
  }
}

export async function desactivarNotificaciones(): Promise<void> {
  const s = await suscripcionActual();
  if (!s) return;
  await api('/avisos/suscripcion', { method: 'DELETE', body: JSON.stringify({ endpoint: s.endpoint }) });
  await s.unsubscribe();
}
