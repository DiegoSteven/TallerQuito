import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useAuth } from '../auth';
import { activarNotificaciones, desactivarNotificaciones, estadoNotificaciones } from '../notificaciones';
import { Icono } from './Iconos';

const OCULTAR_KEY = 'taller.notificaciones.ahora-no';
const esIphone = /iPhone|iPad/.test(navigator.userAgent);

/**
 * Activa las notificaciones del navegador en este equipo.
 * `invitacion`: versión para Inicio, que aparece solo mientras falte activarlas y se puede descartar.
 */
export function Notificaciones({ invitacion = false }: { invitacion?: boolean }) {
  const { usuario } = useAuth();
  const qc = useQueryClient();
  const leAvisa = usuario?.rol === 'DUENO' || usuario?.rol === 'RECEPCION';
  const [oculta, setOculta] = useState(() => invitacion && localStorage.getItem(OCULTAR_KEY) === '1');
  const { data: estado, error } = useQuery({ queryKey: ['notificaciones', usuario?.id], queryFn: estadoNotificaciones, enabled: leAvisa });
  const cambiar = useMutation({
    mutationFn: (activar: boolean) => (activar ? activarNotificaciones() : desactivarNotificaciones()),
    onSettled: () => qc.invalidateQueries({ queryKey: ['notificaciones'] }),
  });

  if (!leAvisa) return null;
  const falta = estado === 'INACTIVAS' || (estado === 'NO_SOPORTADAS' && esIphone);
  if (invitacion && !cambiar.isSuccess && !cambiar.isError && (oculta || !falta)) return null;

  const texto = cambiar.isSuccess && estado === 'ACTIVAS'
    ? 'Listo. Le acabamos de enviar una notificación de prueba a este equipo.'
    : estado === 'ACTIVAS'
      ? 'Activadas en este equipo.'
      : estado === 'BLOQUEADAS'
        ? 'El navegador las tiene bloqueadas. Toque el candado junto a la dirección, permita las notificaciones y recargue la página.'
        : estado === 'NO_SOPORTADAS'
          ? esIphone
            ? 'En iPhone: toque Compartir → Agregar a inicio, abra el sistema desde ese ícono y actívelas ahí.'
            : 'Este navegador no las permite. Use Chrome, Edge o Firefox.'
          : 'Cada mañana a las 8:00, este equipo le recuerda a qué clientes escribir.';
  const problema = (cambiar.error ?? error) as Error | null;

  return (
    <section className="card flex flex-wrap items-center gap-4 p-5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
        <Icono nombre="recordatorios" className="h-5 w-5" />
      </span>
      <div className="min-w-[14rem] flex-1">
        <h2 className="card-title">Notificaciones</h2>
        <p className="text-sm text-slate-500" role="status">{texto}</p>
        {problema && <p className="mt-1 text-sm font-semibold text-red-700">{problema.message}</p>}
      </div>
      {estado === 'INACTIVAS' && (
        <button type="button" className="btn btn-marca btn-sm" disabled={cambiar.isPending} onClick={() => cambiar.mutate(true)}>
          {cambiar.isPending ? 'Activando…' : 'Activar'}
        </button>
      )}
      {estado === 'ACTIVAS' && !invitacion && (
        <button type="button" className="btn btn-borde btn-sm" disabled={cambiar.isPending} onClick={() => cambiar.mutate(false)}>
          Desactivar
        </button>
      )}
      {invitacion && falta && (
        <button
          type="button"
          className="btn btn-borde btn-sm"
          onClick={() => {
            localStorage.setItem(OCULTAR_KEY, '1');
            cambiar.reset();
            setOculta(true);
          }}
        >
          Ahora no
        </button>
      )}
    </section>
  );
}
