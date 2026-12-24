import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { claveBusquedaPlaca, enlaceWhatsapp, mensajeMantenimiento, mensajePendientes, type Recordatorio } from '@taller/shared';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { EstadoServicio } from '../components/Estado';
import { Icono, IconoWhatsApp } from '../components/Iconos';
import { fechaCorta, formatoNumero, type EstadoOrden } from '../tipos';

interface ClienteAviso {
  id: number;
  nombre: string;
  telefono: string | null;
}

export interface FilaRecordatorio {
  vehiculo: { id: number; placa: string; marca: string | null; modelo: string | null };
  cliente: ClienteAviso;
  tipoServicio: { id: number; nombre: string };
  ultimo: { fecha: string; km: number };
  recordatorio: Recordatorio;
}

interface TrabajoPendiente {
  id: number;
  descripcion: string;
  orden: { id: number; numero: number; fecha: string; estado: EstadoOrden };
}

interface GrupoPendientes {
  vehiculo: { id: number; placa: string; marca: string | null; modelo: string | null; anio: number | null; cliente: ClienteAviso };
  trabajos: TrabajoPendiente[];
}

export const usePendientes = () => useQuery({ queryKey: ['pendientes'], queryFn: () => api<GrupoPendientes[]>('/pendientes') });

const nombreCarro = (v: { marca: string | null; modelo: string | null }) => [v.marca, v.modelo].filter(Boolean).join(' ') || '—';

/** Abre el chat del cliente con el mensaje escrito; la persona lo revisa y lo envía. */
function BotonWhatsApp({ telefono, mensaje }: { telefono: string | null; mensaje: string }) {
  const enlace = enlaceWhatsapp(telefono, mensaje);
  if (!enlace) {
    return (
      <button type="button" disabled className="btn btn-borde btn-sm whitespace-nowrap" title="Agregue el celular en la ficha del cliente">
        Sin celular
      </button>
    );
  }
  return (
    <a href={enlace} target="_blank" rel="noreferrer" className="btn btn-sm whitespace-nowrap bg-emerald-700 text-white hover:bg-emerald-800">
      <IconoWhatsApp className="h-4 w-4" />
      WhatsApp
    </a>
  );
}

export function TablaRecordatorios({ filas }: { filas: FilaRecordatorio[] }) {
  if (!filas.length) return <NadaPendiente texto="Nada pendiente por ahora." />;
  return (
    <div className="overflow-x-auto">
      <table className="tabla">
        <thead>
          <tr>
            <th>Placa</th>
            <th>Modelo</th>
            <th>Cliente</th>
            <th>Servicio</th>
            <th>Último</th>
            <th>Estado</th>
            <th>Teléfono</th>
            <th>Avisar</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={`${f.vehiculo.id}-${f.tipoServicio.id}`} className="fila">
              <td>
                <Link to={`/vehiculos/${f.vehiculo.id}`} className="placa whitespace-nowrap text-sm">
                  {f.vehiculo.placa}
                </Link>
              </td>
              <td>{nombreCarro(f.vehiculo)}</td>
              <td className="font-semibold text-tinta">{f.cliente.nombre}</td>
              <td>{f.tipoServicio.nombre}</td>
              <td className="whitespace-nowrap text-slate-500">
                {fechaCorta(f.ultimo.fecha)} · {f.ultimo.km.toLocaleString('es-EC')} km
              </td>
              <td>
                <EstadoServicio r={f.recordatorio} />
              </td>
              <td className="whitespace-nowrap text-slate-500">{f.cliente.telefono ?? '—'}</td>
              <td>
                <BotonWhatsApp
                  telefono={f.cliente.telefono}
                  mensaje={mensajeMantenimiento(
                    { cliente: f.cliente.nombre, vehiculo: f.vehiculo, trabajos: [f.tipoServicio.nombre] },
                    f.recordatorio.estado === 'PRONTO',
                  )}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NadaPendiente({ texto }: { texto: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
        <Icono nombre="check" className="h-6 w-6" />
      </span>
      <p className="text-sm font-semibold text-slate-500">{texto}</p>
    </div>
  );
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function TrabajosPendientes() {
  const { usuario } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error } = usePendientes();
  const [texto, setTexto] = useState('');
  const [ultimo, setUltimo] = useState<TrabajoPendiente | null>(null);

  const marcar = useMutation({
    mutationFn: ({ trabajo, hecho }: { trabajo: TrabajoPendiente; hecho: boolean }) =>
      api(`/pendientes/${trabajo.id}`, { method: 'PATCH', body: JSON.stringify({ hecho }) }),
    onSuccess: (_, { trabajo, hecho }) => {
      setUltimo(hecho ? trabajo : null);
      return qc.invalidateQueries();
    },
    onError: (e: Error) => alert(e.message),
  });

  const q = sinTildes(texto.trim());
  const placa = claveBusquedaPlaca(texto);
  const grupos = (data ?? []).filter(
    ({ vehiculo: v }) =>
      !q || (placa && claveBusquedaPlaca(v.placa).includes(placa)) || sinTildes(`${v.cliente.nombre} ${v.marca ?? ''} ${v.modelo ?? ''}`).includes(q),
  );
  const total = grupos.reduce((n, g) => n + g.trabajos.length, 0);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          className="input max-w-md"
          aria-label="Buscar trabajos pendientes"
          placeholder="Buscar por cliente, placa o modelo"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <span className="ml-auto text-sm text-slate-500">
          {data ? `${total} ${total === 1 ? 'trabajo' : 'trabajos'} en ${grupos.length} ${grupos.length === 1 ? 'vehículo' : 'vehículos'}` : ''}
        </span>
      </div>

      {ultimo && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          <span className="min-w-0 flex-1 break-words">Marcado como hecho: {ultimo.descripcion}</span>
          <button type="button" className="font-bold underline" disabled={marcar.isPending} onClick={() => marcar.mutate({ trabajo: ultimo, hecho: false })}>
            Deshacer
          </button>
        </div>
      )}

      <section className="card overflow-hidden">
        {isLoading ? (
          <p className="p-6 text-center text-sm text-slate-500">Cargando…</p>
        ) : error ? (
          <p className="p-6 text-center text-sm font-semibold text-red-700">{(error as Error).message}</p>
        ) : !grupos.length ? (
          <NadaPendiente texto={q ? `Sin resultados para “${texto.trim()}”.` : 'No hay trabajos pendientes. Se anotan en la orden de trabajo.'} />
        ) : (
          <ul className="divide-y divide-slate-200">
            {grupos.map(({ vehiculo: v, trabajos }) => (
              <li key={v.id} className="p-4 md:px-6">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Link to={`/vehiculos/${v.id}`} className="placa whitespace-nowrap text-sm">
                    {v.placa}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <div className="font-display font-bold text-tinta">
                      {nombreCarro(v)} {v.anio ?? ''}
                    </div>
                    <div className="text-sm text-slate-500">
                      {v.cliente.nombre} · <span className="whitespace-nowrap">{v.cliente.telefono ?? 'sin teléfono'}</span>
                    </div>
                  </div>
                  <BotonWhatsApp
                    telefono={v.cliente.telefono}
                    mensaje={mensajePendientes({ cliente: v.cliente.nombre, vehiculo: v, trabajos: trabajos.map((t) => t.descripcion) })}
                  />
                </div>
                <ul className="mt-2">
                  {trabajos.map((t) => (
                    <li key={t.id} className="flex items-center gap-3 py-1.5">
                      <div className="min-w-0 flex-1">
                        <div className="break-words text-sm font-semibold text-tinta">{t.descripcion}</div>
                        <Link to={`/ordenes/${t.orden.id}`} className="text-xs text-slate-500 underline hover:text-marca">
                          Orden {formatoNumero(t.orden.numero)} · {fechaCorta(t.orden.fecha)}
                          {t.orden.estado === 'ABIERTA' ? ' · en el taller' : ''}
                        </Link>
                      </div>
                      {usuario?.rol !== 'MECANICO' && (
                        <button
                          type="button"
                          className="btn btn-borde btn-sm whitespace-nowrap"
                          disabled={marcar.isPending}
                          onClick={() => marcar.mutate({ trabajo: t, hecho: true })}
                        >
                          Ya se hizo
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Mantenimientos() {
  const [estado, setEstado] = useState<'' | 'LE_TOCA' | 'PRONTO'>('');
  const { data, isLoading } = useQuery({
    queryKey: ['recordatorios', estado],
    queryFn: () => api<FilaRecordatorio[]>(`/recordatorios${estado ? `?estado=${estado}` : ''}`),
  });

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <select className="input w-auto" aria-label="Estado" value={estado} onChange={(e) => setEstado(e.target.value as typeof estado)}>
          <option value="">Todos</option>
          <option value="LE_TOCA">Le toca</option>
          <option value="PRONTO">Pronto</option>
        </select>
        <span className="ml-auto text-sm text-slate-500">{data ? `${data.length} mantenimientos` : 'Cargando…'}</span>
      </div>

      <section className="card overflow-hidden">
        {isLoading ? <p className="p-6 text-center text-sm text-slate-500">Cargando…</p> : <TablaRecordatorios filas={data ?? []} />}
      </section>
    </>
  );
}

export function Recordatorios() {
  const [params, setParams] = useSearchParams();
  const mantenimientos = params.get('ver') === 'mantenimientos';

  return (
    <div className="space-y-5">
      <header>
        <h1 className="page-title">Recordatorios</h1>
        <p className="page-sub">
          {mantenimientos ? 'Según el catálogo y el kilometraje estimado de cada vehículo.' : 'Lo que quedó por hacer en cada vehículo, según sus órdenes.'}
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!mantenimientos} onClick={() => setParams({})} className={`tab ${mantenimientos ? 'tab-off' : 'tab-on'}`}>
          Trabajos pendientes
        </button>
        <button type="button" aria-pressed={mantenimientos} onClick={() => setParams({ ver: 'mantenimientos' })} className={`tab ${mantenimientos ? 'tab-on' : 'tab-off'}`}>
          Por fecha o km
        </button>
      </div>

      {mantenimientos ? <Mantenimientos /> : <TrabajosPendientes />}
    </div>
  );
}
