import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { BuscarProducto } from '../components/BuscarProducto';
import { Icono } from '../components/Iconos';
import { Campo, Modal, oNulo, Paginador } from '../components/Modal';
import { cantidad, dinero, fechaCorta, type Producto, type Proveedor } from '../tipos';
import { useDebounce } from './Clientes';

const POR_PAGINA = 20;

interface CompraFila {
  id: number;
  numeroFactura: string | null;
  fecha: string;
  total: string;
  anulada: boolean;
  notas: string | null;
  proveedor: { id: number; nombre: string };
  _count: { items: number };
}

interface CompraDetalle extends Omit<CompraFila, '_count'> {
  usuario: { nombre: string } | null;
  items: { id: number; cantidad: string; costoUnitario: string; producto: { id: number; nombre: string; codigo: string | null; unidad: string } }[];
}

interface Linea {
  producto: Producto;
  cantidad: string;
  costoUnitario: string;
}

const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guayaquil' });
const decimal = (v: string) => v.replace(',', '.').replace(/[^\d.]/g, '');

/** Compras a proveedores: cada factura suma stock y recalcula el costo promedio de sus repuestos. */
export function Compras() {
  const { usuario } = useAuth();
  const qc = useQueryClient();
  const [texto, setTexto] = useState('');
  const q = useDebounce(texto.trim());
  const [pagina, setPagina] = useState(1);
  useEffect(() => setPagina(1), [q]);
  const [nueva, setNueva] = useState(false);
  const [viendo, setViendo] = useState<number | null>(null);

  const lista = useQuery({
    queryKey: ['compras', q, pagina],
    queryFn: () => api<{ total: number; datos: CompraFila[] }>(`/bodega/compras?pagina=${pagina}&porPagina=${POR_PAGINA}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
    placeholderData: keepPreviousData,
  });

  const refrescar = () => {
    for (const k of ['compras', 'bodega', 'bodega-resumen', 'bodega-buscar', 'bodega-producto', 'bodega-kardex']) qc.invalidateQueries({ queryKey: [k] });
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="eyebrow">Bodega</span>
          <h1 className="page-title">Compras a proveedores</h1>
          <p className="page-sub">Registre cada factura: los repuestos entran a bodega y se actualiza su costo.</p>
        </div>
        <button type="button" className="btn btn-marca" onClick={() => setNueva(true)}>
          <Icono nombre="mas" className="h-4 w-4" />
          Nueva compra
        </button>
      </header>

      <div className="relative">
        <Icono nombre="buscar" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input className="input pl-10" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por proveedor o N° de factura…" />
      </div>

      <section className="card overflow-hidden">
        {lista.isLoading ? (
          <p className="p-6 text-center text-sm text-slate-500">Cargando…</p>
        ) : !lista.data?.datos.length ? (
          <p className="p-8 text-center text-sm text-slate-500">{q ? `Sin resultados para “${q}”.` : 'Aún no hay compras registradas.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="tabla min-w-[640px]">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Proveedor</th>
                  <th>Factura</th>
                  <th className="text-right">Repuestos</th>
                  <th className="text-right">Total</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lista.data.datos.map((c) => (
                  <tr key={c.id} className={`fila cursor-pointer ${c.anulada ? 'opacity-60' : ''}`} onClick={() => setViendo(c.id)}>
                    <td className="whitespace-nowrap">{fechaCorta(c.fecha)}</td>
                    <td className="font-semibold text-tinta">{c.proveedor.nombre}</td>
                    <td className="text-slate-600">{c.numeroFactura ?? '—'}</td>
                    <td className="text-right">{c._count.items}</td>
                    <td className={`text-right font-semibold ${c.anulada ? 'line-through' : ''}`}>{dinero(c.total)}</td>
                    <td>{c.anulada && <span className="chip bg-red-100 text-red-800">Anulada</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Paginador pagina={pagina} porPagina={POR_PAGINA} total={lista.data?.total ?? 0} onPagina={setPagina} />
      </section>

      {nueva && (
        <NuevaCompra
          onCerrar={() => setNueva(false)}
          onGuardada={() => {
            refrescar();
            setNueva(false);
          }}
        />
      )}
      {viendo != null && <DetalleCompra id={viendo} puedeAnular={usuario?.rol === 'DUENO'} onCerrar={() => setViendo(null)} onAnulada={refrescar} />}
    </div>
  );
}

function NuevaCompra({ onCerrar, onGuardada }: { onCerrar: () => void; onGuardada: () => void }) {
  const qc = useQueryClient();
  const proveedores = useQuery({ queryKey: ['proveedores'], queryFn: () => api<Proveedor[]>('/bodega/proveedores') });
  const [proveedorId, setProveedorId] = useState('');
  const [nuevoProveedor, setNuevoProveedor] = useState<string | null>(null);
  const [factura, setFactura] = useState('');
  const [fecha, setFecha] = useState(hoy());
  const [notas, setNotas] = useState('');
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [error, setError] = useState<string | null>(null);

  const total = lineas.reduce((s, l) => s + (Number(l.cantidad) || 0) * (Number(l.costoUnitario) || 0), 0);

  const agregar = (p: Producto) => {
    if (lineas.some((l) => l.producto.id === p.id)) return;
    setLineas([...lineas, { producto: p, cantidad: '1', costoUnitario: p.costoPromedio ? String(Number(p.costoPromedio)) : '' }]);
  };
  const cambiar = (i: number, cambio: Partial<Linea>) => setLineas(lineas.map((l, j) => (j === i ? { ...l, ...cambio } : l)));

  const guardar = useMutation({
    mutationFn: async () => {
      let idProveedor = Number(proveedorId);
      if (nuevoProveedor !== null) {
        if (nuevoProveedor.trim().length < 2) throw new Error('Escriba el nombre del proveedor');
        const p = await api<Proveedor>('/bodega/proveedores', { method: 'POST', body: JSON.stringify({ nombre: nuevoProveedor.trim() }) });
        qc.invalidateQueries({ queryKey: ['proveedores'] });
        idProveedor = p.id;
      }
      if (!idProveedor) throw new Error('Elija el proveedor');
      if (!lineas.length) throw new Error('Agregue al menos un repuesto');
      const items = lineas.map((l) => ({ productoId: l.producto.id, cantidad: Number(l.cantidad), costoUnitario: Number(l.costoUnitario) }));
      if (items.some((i) => !(i.cantidad > 0))) throw new Error('Cada repuesto debe tener una cantidad mayor a 0');
      if (items.some((i) => Number.isNaN(i.costoUnitario))) throw new Error('Revise los costos');
      return api('/bodega/compras', {
        method: 'POST',
        body: JSON.stringify({ proveedorId: idProveedor, numeroFactura: oNulo(factura), fecha, notas: oNulo(notas), items }),
      });
    },
    onSuccess: onGuardada,
    onError: (e: Error) => setError(e.message.includes('proveedores_nombre') || e.message.includes('nombre') ? 'Ya existe un proveedor con ese nombre: elíjalo de la lista' : e.message),
  });

  return (
    <Modal
      titulo="Nueva compra"
      subtitulo="Los repuestos entran a bodega al guardar."
      onCerrar={onCerrar}
      onGuardar={() => guardar.mutate()}
      guardando={guardar.isPending}
      error={error}
      textoGuardar={`Guardar compra · ${dinero(total)}`}
      ancho="max-w-3xl"
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo etiqueta="Proveedor *" className="sm:col-span-3">
          {nuevoProveedor === null ? (
            <div className="flex gap-2">
              <select className="input" value={proveedorId} onChange={(e) => setProveedorId(e.target.value)}>
                <option value="">— Elija —</option>
                {proveedores.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-borde shrink-0" onClick={() => setNuevoProveedor('')}>
                <Icono nombre="mas" className="h-4 w-4" />
                Nuevo
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input className="input" autoFocus value={nuevoProveedor} placeholder="Nombre del proveedor nuevo" onChange={(e) => setNuevoProveedor(e.target.value)} />
              <button type="button" className="btn btn-borde shrink-0" onClick={() => setNuevoProveedor(null)}>
                Elegir de la lista
              </button>
            </div>
          )}
        </Campo>
        <Campo etiqueta="N° de factura">
          <input className="input" value={factura} onChange={(e) => setFactura(e.target.value)} placeholder="001-001-000123" />
        </Campo>
        <Campo etiqueta="Fecha *">
          <input className="input" type="date" value={fecha} max={hoy()} onChange={(e) => setFecha(e.target.value)} required />
        </Campo>
        <Campo etiqueta="Notas">
          <input className="input" value={notas} onChange={(e) => setNotas(e.target.value)} />
        </Campo>
      </div>

      <div className="mt-5">
        <span className="label">Repuestos</span>
        <BuscarProducto onElegir={agregar} placeholder="Buscar el repuesto para agregarlo…" />
        <p className="mt-1 text-xs text-slate-500">
          ¿No está? <Link to="/bodega" className="font-semibold text-marca hover:underline">Créelo en Bodega</Link> y vuelva.
        </p>
        {!!lineas.length && (
          <table className="tabla mt-3">
            <thead>
              <tr>
                <th>Repuesto</th>
                <th className="w-28 text-right">Cantidad</th>
                <th className="w-32 text-right">Costo unit. ($)</th>
                <th className="w-24 text-right">Subtotal</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {lineas.map((l, i) => (
                <tr key={l.producto.id}>
                  <td>
                    <span className="font-semibold text-tinta">{l.producto.nombre}</span>
                    <span className="block text-xs text-slate-500">
                      hay {cantidad(l.producto.stock)} {l.producto.unidad}
                    </span>
                  </td>
                  <td>
                    <input className="input text-right" inputMode="decimal" value={l.cantidad} onChange={(e) => cambiar(i, { cantidad: decimal(e.target.value) })} />
                  </td>
                  <td>
                    <input className="input text-right" inputMode="decimal" value={l.costoUnitario} placeholder="0.00" onChange={(e) => cambiar(i, { costoUnitario: decimal(e.target.value) })} />
                  </td>
                  <td className="text-right font-semibold">{dinero((Number(l.cantidad) || 0) * (Number(l.costoUnitario) || 0))}</td>
                  <td className="text-right">
                    <button type="button" className="text-slate-400 hover:text-red-600" aria-label="Quitar" onClick={() => setLineas(lineas.filter((_, j) => j !== i))}>
                      <Icono nombre="cerrar" className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Modal>
  );
}

function DetalleCompra({ id, puedeAnular, onCerrar, onAnulada }: { id: number; puedeAnular: boolean; onCerrar: () => void; onAnulada: () => void }) {
  const qc = useQueryClient();
  const compra = useQuery({ queryKey: ['compra', id], queryFn: () => api<CompraDetalle>(`/bodega/compras/${id}`) });
  const anular = useMutation({
    mutationFn: () => api(`/bodega/compras/${id}/anular`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['compra', id] });
      onAnulada();
    },
    onError: (e: Error) => alert(e.message),
  });
  const c = compra.data;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-tinta/60 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" onClick={onCerrar}>
      <div className="card my-6 w-full max-w-2xl p-6" onClick={(e) => e.stopPropagation()}>
        {!c ? (
          <p className="text-sm text-slate-500">Cargando…</p>
        ) : (
          <>
            <h2 className="font-display text-xl font-black text-tinta">
              {c.proveedor.nombre} {c.anulada && <span className="chip ml-2 bg-red-100 align-middle text-red-800">Anulada</span>}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {fechaCorta(c.fecha)}
              {c.numeroFactura ? ` · Factura ${c.numeroFactura}` : ''}
              {c.usuario ? ` · registró ${c.usuario.nombre}` : ''}
            </p>
            <table className="tabla mt-4">
              <thead>
                <tr>
                  <th>Repuesto</th>
                  <th className="text-right">Cantidad</th>
                  <th className="text-right">Costo unit.</th>
                  <th className="text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {c.items.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <Link to={`/bodega/${i.producto.id}`} className="font-semibold text-tinta hover:text-marca">
                        {i.producto.nombre}
                      </Link>
                    </td>
                    <td className="text-right">
                      {cantidad(i.cantidad)} {i.producto.unidad}
                    </td>
                    <td className="text-right">{dinero(i.costoUnitario)}</td>
                    <td className="text-right font-semibold">{dinero(Number(i.cantidad) * Number(i.costoUnitario))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-right font-display text-lg font-black text-tinta">Total {dinero(c.total)}</p>
            {c.notas && <p className="mt-2 text-sm text-slate-600">{c.notas}</p>}
            <div className="mt-6 flex justify-end gap-2">
              {puedeAnular && !c.anulada && (
                <button
                  type="button"
                  className="btn btn-borde text-red-700"
                  disabled={anular.isPending}
                  onClick={() => confirm('¿Anular esta compra? Sus cantidades saldrán de bodega.') && anular.mutate()}
                >
                  Anular compra
                </button>
              )}
              <button type="button" className="btn btn-marca" onClick={onCerrar}>
                Cerrar
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
