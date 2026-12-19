import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '../api';
import { BODEGA_ACTIVA } from '@taller/shared';
import { dinero } from '../tipos';

interface Resumen {
  desde: string;
  hasta: string;
  ordenes: number;
  valorRegistrado: number;
  porMes: { mes: string; ordenes: number; total: number }[];
  topServicios: { nombre: string; veces: number }[];
  porMarca: { marca: string; ordenes: number }[];
}

interface ResumenBodega {
  productos: number;
  ventaRepuestos: number;
  gananciaRepuestos: number;
}

type Rango = '3' | '6' | '12' | 'anio';
const RANGOS: { valor: Rango; texto: string }[] = [
  { valor: '3', texto: '3 meses' },
  { valor: '6', texto: '6 meses' },
  { valor: '12', texto: '12 meses' },
  { valor: 'anio', texto: 'Este año' },
];

const isoDia = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Guayaquil' });
function fechasDe(r: Rango) {
  const hoy = new Date();
  const desde = r === 'anio' ? new Date(hoy.getFullYear(), 0, 1) : new Date(hoy.getFullYear(), hoy.getMonth() - Number(r) + 1, 1);
  return { desde: isoDia(desde), hasta: isoDia(hoy) };
}
const nombreMes = (iso: string, largo = false) =>
  new Date(iso).toLocaleDateString('es-EC', { month: largo ? 'long' : 'short', year: largo ? 'numeric' : '2-digit', timeZone: 'UTC' });

/** Estadísticas del taller (solo el dueño): cuántos carros, cuánto se registró y qué trabajos salen más. */
export function Estadisticas() {
  const [rango, setRango] = useState<Rango>('12');
  const { desde, hasta } = fechasDe(rango);
  const datos = useQuery({
    queryKey: ['estadisticas', desde, hasta],
    queryFn: () => api<Resumen>(`/estadisticas?desde=${desde}&hasta=${hasta}T23:59:59`),
  });
  const bodega = useQuery({
    queryKey: ['bodega-resumen', desde, hasta],
    queryFn: () => api<ResumenBodega>(`/bodega/productos/resumen?desde=${desde}&hasta=${hasta}T23:59:59`),
    enabled: BODEGA_ACTIVA,
  });

  // Todos los meses del rango, aunque alguno no tenga órdenes (para no saltarse barras).
  const meses = useMemo(() => {
    if (!datos.data) return [];
    const porClave = new Map(datos.data.porMes.map((m) => [m.mes.slice(0, 7), m]));
    const lista: { mes: string; ordenes: number; total: number }[] = [];
    const d = new Date(`${desde.slice(0, 7)}-01T00:00:00Z`);
    const fin = hasta.slice(0, 7);
    while (d.toISOString().slice(0, 7) <= fin) {
      const clave = d.toISOString().slice(0, 7);
      lista.push(porClave.get(clave) ?? { mes: d.toISOString(), ordenes: 0, total: 0 });
      d.setUTCMonth(d.getUTCMonth() + 1);
    }
    return lista;
  }, [datos.data, desde, hasta]);

  const r = datos.data;
  const promedio = r && r.ordenes ? r.valorRegistrado / r.ordenes : 0;
  const mejorMes = meses.reduce<(typeof meses)[number] | null>((m, x) => (!m || x.total > m.total ? x : m), null);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="eyebrow">Administración</span>
          <h1 className="page-title">Estadísticas</h1>
          <p className="page-sub">Órdenes entregadas y en taller (sin las anuladas), por fecha de la orden.</p>
        </div>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {RANGOS.map((x) => (
            <button
              key={x.valor}
              type="button"
              onClick={() => setRango(x.valor)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${rango === x.valor ? 'bg-white text-tinta shadow-sm' : 'text-slate-500 hover:text-tinta'}`}
            >
              {x.texto}
            </button>
          ))}
        </div>
      </header>

      {datos.isLoading ? (
        <p className="p-6 text-center text-sm text-slate-500">Cargando…</p>
      ) : datos.error ? (
        <p className="p-6 text-center text-sm text-red-700">{(datos.error as Error).message}</p>
      ) : r ? (
        <>
          <section className={`grid gap-3 sm:grid-cols-2 ${BODEGA_ACTIVA ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
            <Tile titulo="Órdenes" valor={r.ordenes.toLocaleString('es-EC')} nota={`${nombreMes(desde)} – ${nombreMes(hasta)}`} />
            <Tile titulo="Valor registrado" valor={dinero(r.valorRegistrado)} nota="suma de los totales de las órdenes" />
            <Tile titulo="Promedio por orden" valor={dinero(promedio)} nota={mejorMes?.total ? `mejor mes: ${nombreMes(mejorMes.mes, true)}` : '—'} />
            {!BODEGA_ACTIVA ? null : bodega.data && bodega.data.ventaRepuestos > 0 ? (
              <Tile titulo="Ganancia en repuestos de bodega" valor={dinero(bodega.data.gananciaRepuestos)} nota={`sobre ${dinero(bodega.data.ventaRepuestos)} vendidos`} />
            ) : (
              <Tile titulo="Ganancia en repuestos" valor="—" nota="aparece cuando se usen repuestos de bodega" />
            )}
          </section>

          <section className="card overflow-hidden">
            <div className="card-head">
              <div>
                <h2 className="card-title">Valor registrado por mes</h2>
                <p className="text-xs text-slate-500">Pase el mouse sobre una barra para ver el detalle.</p>
              </div>
            </div>
            <BarrasMes meses={meses} />
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="card overflow-hidden">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Trabajos más frecuentes</h2>
                  <p className="text-xs text-slate-500">En cuántas órdenes aparece cada servicio del catálogo.</p>
                </div>
              </div>
              <BarrasHorizontales filas={r.topServicios.map((s) => ({ nombre: s.nombre, valor: s.veces }))} unidad="órdenes" vacio="Aún no hay trabajos del catálogo en este rango." />
            </section>
            <section className="card overflow-hidden">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Marcas que más vienen</h2>
                  <p className="text-xs text-slate-500">Órdenes por marca del vehículo.</p>
                </div>
              </div>
              <BarrasHorizontales filas={r.porMarca.map((m) => ({ nombre: m.marca, valor: m.ordenes }))} unidad="órdenes" vacio="Sin órdenes en este rango." />
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}

function Tile({ titulo, valor, nota }: { titulo: string; valor: string; nota: string }) {
  return (
    <div className="card p-4">
      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{titulo}</span>
      <span className="mt-1 block font-display text-3xl font-black text-tinta">{valor}</span>
      <span className="block text-xs text-slate-500">{nota}</span>
    </div>
  );
}

/** Columnas por mes (una sola serie, un solo color). Tooltip al pasar el mouse; tabla para leer los números. */
function BarrasMes({ meses }: { meses: { mes: string; ordenes: number; total: number }[] }) {
  const [activo, setActivo] = useState<number | null>(null);
  const [verTabla, setVerTabla] = useState(false);
  const max = Math.max(1, ...meses.map((m) => m.total));
  // Escala "redonda" para las líneas guía.
  const paso = 10 ** Math.floor(Math.log10(max));
  const tope = Math.ceil(max / paso) * paso;
  const guias = [0, 0.5, 1].map((f) => tope * f);

  if (!meses.some((m) => m.ordenes)) return <p className="p-8 text-center text-sm text-slate-500">Sin órdenes en este rango.</p>;

  return (
    <div className="p-5">
      <div className="relative h-56 pl-14">
        {guias.map((g) => (
          <div key={g} className="absolute left-14 right-0 border-t border-slate-100" style={{ bottom: `${(g / tope) * 100}%` }}>
            <span className="absolute -left-14 -translate-y-1/2 text-[11px] text-slate-400">{g >= 1000 ? `$${(g / 1000).toLocaleString('es-EC')}k` : `$${g}`}</span>
          </div>
        ))}
        <div className="relative flex h-full items-end gap-1.5">
          {meses.map((m, i) => (
            <div
              key={m.mes}
              className="group relative flex h-full flex-1 cursor-default items-end justify-center"
              onMouseEnter={() => setActivo(i)}
              onMouseLeave={() => setActivo(null)}
            >
              <div
                className={`w-full max-w-10 rounded-t ${activo === i ? 'bg-marca' : 'bg-marca/75'}`}
                style={{ height: `${(m.total / tope) * 100}%`, minHeight: m.total ? 2 : 0 }}
              />
              {activo === i && (
                <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg bg-tinta px-3 py-2 text-xs text-white shadow-lg">
                  <b className="block capitalize">{nombreMes(m.mes, true)}</b>
                  {dinero(m.total)} · {m.ordenes} órdenes
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex gap-1.5 pl-14">
        {meses.map((m) => (
          <span key={m.mes} className="flex-1 text-center text-[11px] capitalize text-slate-500">
            {nombreMes(m.mes)}
          </span>
        ))}
      </div>
      <button type="button" className="mt-3 text-xs font-semibold text-slate-500 underline hover:text-marca" onClick={() => setVerTabla(!verTabla)}>
        {verTabla ? 'Ocultar tabla' : 'Ver como tabla'}
      </button>
      {verTabla && (
        <table className="tabla mt-2">
          <thead>
            <tr>
              <th>Mes</th>
              <th className="text-right">Órdenes</th>
              <th className="text-right">Valor</th>
            </tr>
          </thead>
          <tbody>
            {meses.map((m) => (
              <tr key={m.mes}>
                <td className="capitalize">{nombreMes(m.mes, true)}</td>
                <td className="text-right">{m.ordenes}</td>
                <td className="text-right">{dinero(m.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** Ranking con barra y número al lado (se lee como tabla). */
function BarrasHorizontales({ filas, unidad, vacio }: { filas: { nombre: string; valor: number }[]; unidad: string; vacio: string }) {
  if (!filas.length) return <p className="p-8 text-center text-sm text-slate-500">{vacio}</p>;
  const max = Math.max(...filas.map((f) => f.valor));
  return (
    <ul className="space-y-2.5 p-5">
      {filas.map((f) => (
        <li key={f.nombre} className="grid grid-cols-[minmax(0,10rem)_1fr_3rem] items-center gap-3 text-sm" title={`${f.nombre}: ${f.valor} ${unidad}`}>
          <span className="truncate text-slate-700">{f.nombre}</span>
          <span className="h-2.5 rounded-r bg-slate-100">
            <span className="block h-full rounded-r bg-tinta/80" style={{ width: `${(f.valor / max) * 100}%` }} />
          </span>
          <span className="text-right font-semibold text-tinta">{f.valor}</span>
        </li>
      ))}
    </ul>
  );
}
