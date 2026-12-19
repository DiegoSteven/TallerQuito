import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { Icono } from '../components/Iconos';
import { cantidad, fechaHora } from '../tipos';

interface ConteoFila {
  id: number;
  fecha: string;
  estado: 'BORRADOR' | 'APLICADO';
  nota: string | null;
  aplicadoEn: string | null;
  usuario: { nombre: string } | null;
  _count: { items: number; movimientos: number };
}

interface ConteoDetalle extends Omit<ConteoFila, '_count'> {
  items: {
    id: number;
    productoId: number;
    stockSistema: string;
    contado: string | null;
    producto: { id: number; nombre: string; codigo: string | null; unidad: string; ubicacion: string | null; stock: string };
  }[];
}

const decimal = (v: string) => v.replace(',', '.').replace(/[^\d.]/g, '');

/**
 * Inventario físico: se cuenta lo que hay en la estantería y, al aplicar, cada diferencia queda como AJUSTE en el kardex.
 * Es un borrador hasta "Aplicar". El primer inventario sirve como carga inicial de la bodega.
 */
export function Inventario() {
  const { usuario } = useAuth();
  const esDueno = usuario?.rol === 'DUENO';
  const qc = useQueryClient();
  const lista = useQuery({ queryKey: ['inventarios'], queryFn: () => api<ConteoFila[]>('/bodega/inventarios') });
  const borrador = lista.data?.find((c) => c.estado === 'BORRADOR');
  const [abierto, setAbierto] = useState<number | null>(null);
  const idVisible = abierto ?? borrador?.id ?? null;

  const crear = useMutation({
    mutationFn: () => api<ConteoDetalle>('/bodega/inventarios', { method: 'POST' }),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ['inventarios'] });
      setAbierto(c.id);
    },
    onError: (e: Error) => alert(e.message),
  });

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="eyebrow">Bodega</span>
          <h1 className="page-title">Inventario físico</h1>
          <p className="page-sub">Cuente lo que hay en la estantería. Al aplicar, el sistema se corrige y la diferencia queda en el kardex.</p>
        </div>
        {!borrador && (
          <button type="button" className="btn btn-marca" disabled={crear.isPending} onClick={() => crear.mutate()}>
            <Icono nombre="inventario" className="h-4 w-4" />
            {crear.isPending ? 'Preparando…' : 'Empezar inventario'}
          </button>
        )}
      </header>

      {idVisible != null && <Conteo key={idVisible} id={idVisible} esDueno={esDueno} onCerrar={() => setAbierto(null)} />}

      <section className="card overflow-hidden">
        <div className="card-head">
          <h2 className="card-title">Inventarios anteriores</h2>
        </div>
        {lista.isLoading ? (
          <p className="p-6 text-center text-sm text-slate-500">Cargando…</p>
        ) : !lista.data?.length ? (
          <p className="p-8 text-center text-sm text-slate-500">
            Aún no hay inventarios. El primero sirve para cargar lo que ya hay en bodega: cree los repuestos, empiece un inventario y escriba lo contado.
          </p>
        ) : (
          <table className="tabla">
            <thead>
              <tr>
                <th>Empezado</th>
                <th>Estado</th>
                <th className="text-right">Repuestos</th>
                <th className="text-right">Ajustes</th>
                <th>Por</th>
              </tr>
            </thead>
            <tbody>
              {lista.data.map((c) => (
                <tr key={c.id} className={`fila cursor-pointer ${c.id === idVisible ? 'bg-slate-50' : ''}`} onClick={() => setAbierto(c.id)}>
                  <td>{fechaHora(c.fecha)}</td>
                  <td>
                    {c.estado === 'BORRADOR' ? (
                      <span className="chip bg-amber-100 text-amber-800">Borrador</span>
                    ) : (
                      <span className="chip bg-emerald-100 text-emerald-800">Aplicado {c.aplicadoEn ? fechaHora(c.aplicadoEn) : ''}</span>
                    )}
                  </td>
                  <td className="text-right">{c._count.items}</td>
                  <td className="text-right">{c._count.movimientos}</td>
                  <td className="text-slate-600">{c.usuario?.nombre ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Conteo({ id, esDueno, onCerrar }: { id: number; esDueno: boolean; onCerrar: () => void }) {
  const qc = useQueryClient();
  const conteo = useQuery({ queryKey: ['inventario', id], queryFn: () => api<ConteoDetalle>(`/bodega/inventarios/${id}`) });
  const [contados, setContados] = useState<Record<number, string>>({});
  const [filtro, setFiltro] = useState('');
  const [cambios, setCambios] = useState(false);

  useEffect(() => {
    if (!conteo.data) return;
    setContados(Object.fromEntries(conteo.data.items.map((i) => [i.productoId, i.contado == null ? '' : String(Number(i.contado))])));
    setCambios(false);
  }, [conteo.data]);

  const c = conteo.data;
  const editable = c?.estado === 'BORRADOR';

  const refrescar = () => {
    for (const k of ['inventarios', 'inventario', 'bodega', 'bodega-resumen', 'bodega-buscar', 'bodega-producto', 'bodega-kardex']) qc.invalidateQueries({ queryKey: [k] });
  };

  const cuerpo = () =>
    JSON.stringify({
      items: Object.entries(contados).map(([productoId, v]) => ({ productoId: Number(productoId), contado: v.trim() === '' ? null : Number(v) })),
    });

  const guardar = useMutation({
    mutationFn: () => api(`/bodega/inventarios/${id}`, { method: 'PATCH', body: cuerpo() }),
    onSuccess: refrescar,
    onError: (e: Error) => alert(e.message),
  });
  const aplicar = useMutation({
    mutationFn: async () => {
      await api(`/bodega/inventarios/${id}`, { method: 'PATCH', body: cuerpo() });
      return api(`/bodega/inventarios/${id}/aplicar`, { method: 'POST' });
    },
    onSuccess: refrescar,
    onError: (e: Error) => alert(e.message),
  });
  const descartar = useMutation({
    mutationFn: () => api(`/bodega/inventarios/${id}/descartar`, { method: 'POST' }),
    onSuccess: () => {
      refrescar();
      onCerrar();
    },
    onError: (e: Error) => alert(e.message),
  });

  const filas = useMemo(() => {
    const t = filtro.trim().toLowerCase();
    return (c?.items ?? []).filter((i) => !t || `${i.producto.nombre} ${i.producto.codigo ?? ''} ${i.producto.ubicacion ?? ''}`.toLowerCase().includes(t));
  }, [c, filtro]);

  if (!c) return <p className="p-6 text-center text-sm text-slate-500">Cargando…</p>;

  // En el borrador se compara contra el stock de ahora (por si se usaron repuestos mientras se contaba).
  const sistema = (i: ConteoDetalle['items'][number]) => Number(editable ? i.producto.stock : i.stockSistema);
  const contadosN = c.items.filter((i) => (contados[i.productoId] ?? '') !== '').length;
  const conDiferencia = c.items.filter((i) => {
    const v = contados[i.productoId] ?? '';
    return v !== '' && Number(v) !== sistema(i);
  }).length;

  return (
    <section className="card overflow-hidden">
      <div className="card-head">
        <div>
          <h2 className="card-title">{editable ? 'Inventario en curso' : `Inventario del ${fechaHora(c.fecha)}`}</h2>
          <p className="text-sm text-slate-500">
            {contadosN} de {c.items.length} contados · {conDiferencia} con diferencia
            {editable && ' · lo que no se cuente queda igual'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {editable ? (
            <>
              <button type="button" className="btn btn-borde text-red-700" disabled={descartar.isPending} onClick={() => confirm('¿Descartar este inventario? Se pierde lo contado.') && descartar.mutate()}>
                Descartar
              </button>
              <button type="button" className="btn btn-borde" disabled={guardar.isPending || !cambios} onClick={() => guardar.mutate()}>
                {guardar.isPending ? 'Guardando…' : cambios ? 'Guardar borrador' : 'Borrador guardado'}
              </button>
              {esDueno && (
                <button
                  type="button"
                  className="btn btn-marca"
                  disabled={aplicar.isPending || !contadosN}
                  onClick={() => confirm(`¿Aplicar el inventario? Se ajustarán ${conDiferencia} repuesto(s) y no se podrá deshacer.`) && aplicar.mutate()}
                >
                  {aplicar.isPending ? 'Aplicando…' : 'Aplicar inventario'}
                </button>
              )}
            </>
          ) : (
            <button type="button" className="btn btn-borde" onClick={onCerrar}>
              Cerrar
            </button>
          )}
        </div>
      </div>
      {editable && !esDueno && <p className="border-b border-slate-100 bg-amber-50 px-5 py-2 text-sm text-amber-800">Guarde el borrador; el dueño lo revisa y lo aplica.</p>}
      <div className="border-b border-slate-100 px-5 py-3">
        <input className="input" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar por nombre, código o ubicación…" />
      </div>
      <div className="max-h-[60vh] overflow-auto">
        <table className="tabla min-w-[640px]">
          <thead className="sticky top-0 bg-white">
            <tr>
              <th>Repuesto</th>
              <th>Ubicación</th>
              <th className="text-right">Sistema</th>
              <th className="w-36 text-right">Contado</th>
              <th className="text-right">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((i) => {
              const v = contados[i.productoId] ?? '';
              const dif = v === '' ? null : Number(v) - sistema(i);
              return (
                <tr key={i.id} className={dif ? 'bg-amber-50/60' : ''}>
                  <td>
                    <span className="font-semibold text-tinta">{i.producto.nombre}</span>
                    {i.producto.codigo && <span className="block text-xs text-slate-500">{i.producto.codigo}</span>}
                  </td>
                  <td className="text-slate-600">{i.producto.ubicacion ?? '—'}</td>
                  <td className="text-right">
                    {cantidad(sistema(i))} <span className="text-xs text-slate-500">{i.producto.unidad}</span>
                  </td>
                  <td>
                    {editable ? (
                      <input
                        className="input text-right"
                        inputMode="decimal"
                        value={v}
                        placeholder="—"
                        onChange={(e) => {
                          setContados({ ...contados, [i.productoId]: decimal(e.target.value) });
                          setCambios(true);
                        }}
                      />
                    ) : (
                      <span className="block text-right">{i.contado == null ? '—' : cantidad(i.contado)}</span>
                    )}
                  </td>
                  <td className={`text-right font-bold ${dif == null || dif === 0 ? 'text-slate-400' : dif < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                    {dif == null ? '' : dif === 0 ? 'igual' : `${dif > 0 ? '+' : ''}${cantidad(dif)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
