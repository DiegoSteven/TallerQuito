import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { Icono } from '../components/Iconos';
import { cantidad, dinero, ESTADOS_STOCK, fechaHora, formatoNumero, type Producto } from '../tipos';
import { ModalProducto } from './Bodega';

type TipoMovimiento = 'COMPRA' | 'ANULA_COMPRA' | 'ORDEN' | 'DEVOLUCION_ORDEN' | 'AJUSTE';

interface Movimiento {
  id: number;
  tipo: TipoMovimiento;
  cantidad: string;
  costoUnitario?: string | null;
  stockResultante: string;
  nota: string | null;
  creadoEn: string;
  usuario: { nombre: string } | null;
  orden: { id: number; numero: number; vehiculo: { placa: string } } | null;
  compra: { id: number; numeroFactura: string | null; proveedor: { nombre: string } } | null;
}

const TIPOS: Record<TipoMovimiento, string> = {
  COMPRA: 'Compra',
  ANULA_COMPRA: 'Compra anulada',
  ORDEN: 'Usado en orden',
  DEVOLUCION_ORDEN: 'Devuelto de orden',
  AJUSTE: 'Ajuste de inventario',
};

/** Ficha del repuesto con su kardex (todas sus entradas y salidas). */
export function ProductoFicha() {
  const id = Number(useParams().id);
  const { usuario } = useAuth();
  const esDueno = usuario?.rol === 'DUENO';
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);

  const producto = useQuery({ queryKey: ['bodega-producto', id], queryFn: () => api<Producto>(`/bodega/productos/${id}`) });
  const kardex = useQuery({ queryKey: ['bodega-kardex', id], queryFn: () => api<Movimiento[]>(`/bodega/productos/${id}/kardex`) });

  if (producto.isLoading) return <p className="p-6 text-center text-sm text-slate-500">Cargando…</p>;
  if (!producto.data) return <p className="p-6 text-center text-sm text-red-700">{(producto.error as Error)?.message ?? 'No encontrado'}</p>;
  const p = producto.data;
  const estado = ESTADOS_STOCK[p.estadoStock];

  return (
    <div className="space-y-5">
      <Link to="/bodega" className="text-sm font-semibold text-slate-500 hover:text-marca">
        ← Bodega
      </Link>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="eyebrow">{[p.codigo, p.categoria].filter(Boolean).join(' · ') || 'Repuesto'}</span>
          <h1 className="page-title">{p.nombre}</h1>
          <p className="page-sub">{[p.marca, p.ubicacion && `Ubicación: ${p.ubicacion}`, !p.activo && 'Desactivado'].filter(Boolean).join(' · ') || ' '}</p>
        </div>
        {usuario?.rol !== 'MECANICO' && (
          <button type="button" className="btn btn-borde" onClick={() => setEditando(true)}>
            <Icono nombre="editar" className="h-4 w-4" />
            Editar
          </button>
        )}
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className={`card p-4 ${Number(p.stock) < 0 ? 'border-red-300 bg-red-50/60' : ''}`}>
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Stock</span>
          <span className={`mt-1 block font-display text-3xl font-black ${Number(p.stock) < 0 ? 'text-red-700' : 'text-tinta'}`}>
            {cantidad(p.stock)} <span className="text-base font-semibold text-slate-500">{p.unidad}</span>
          </span>
          <span className={`chip mt-1 ${estado.clase}`}>{estado.texto}</span>
        </div>
        <div className="card p-4">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Stock mínimo</span>
          <span className="mt-1 block font-display text-3xl font-black text-tinta">{cantidad(p.stockMinimo)}</span>
          <span className="block text-xs text-slate-500">al llegar aquí: comprar pronto</span>
        </div>
        <div className="card p-4">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Precio de venta</span>
          <span className="mt-1 block font-display text-3xl font-black text-tinta">{dinero(p.precioVenta)}</span>
        </div>
        {esDueno && (
          <div className="card p-4">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Costo promedio</span>
            <span className="mt-1 block font-display text-3xl font-black text-tinta">{dinero(p.costoPromedio ?? 0)}</span>
            <span className="block text-xs text-slate-500">
              margen {p.margen == null ? '—' : `${p.margen.toFixed(0)}%`} · en bodega {dinero(p.valorStock ?? 0)}
            </span>
          </div>
        )}
      </section>

      <section className="card overflow-hidden">
        <div className="card-head">
          <h2 className="card-title">Kardex</h2>
          <span className="text-sm text-slate-500">Entradas y salidas, la más reciente primero</span>
        </div>
        {kardex.isLoading ? (
          <p className="p-6 text-center text-sm text-slate-500">Cargando…</p>
        ) : !kardex.data?.length ? (
          <p className="p-8 text-center text-sm text-slate-500">Sin movimientos todavía. El stock entra con una compra o con el inventario físico.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="tabla min-w-[760px]">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Movimiento</th>
                  <th>Detalle</th>
                  <th className="text-right">Cantidad</th>
                  {esDueno && <th className="text-right">Costo</th>}
                  <th className="text-right">Queda</th>
                  <th>Usuario</th>
                </tr>
              </thead>
              <tbody>
                {kardex.data.map((m) => {
                  const n = Number(m.cantidad);
                  return (
                    <tr key={m.id} className="fila">
                      <td className="whitespace-nowrap text-slate-600">{fechaHora(m.creadoEn)}</td>
                      <td className="font-semibold text-tinta">{TIPOS[m.tipo]}</td>
                      <td className="text-slate-600">
                        {m.orden ? (
                          <Link className="font-semibold text-marca hover:underline" to={`/ordenes/${m.orden.id}`}>
                            Orden {formatoNumero(m.orden.numero)} · {m.orden.vehiculo.placa}
                          </Link>
                        ) : m.compra ? (
                          <span>
                            {m.compra.proveedor.nombre}
                            {m.compra.numeroFactura ? ` · Fact. ${m.compra.numeroFactura}` : ''}
                          </span>
                        ) : (
                          (m.nota ?? '—')
                        )}
                      </td>
                      <td className={`text-right font-bold ${n < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                        {n > 0 ? '+' : ''}
                        {cantidad(n)}
                      </td>
                      {esDueno && <td className="text-right text-slate-600">{m.costoUnitario != null ? dinero(m.costoUnitario) : '—'}</td>}
                      <td className={`text-right font-semibold ${Number(m.stockResultante) < 0 ? 'text-red-700' : 'text-tinta'}`}>{cantidad(m.stockResultante)}</td>
                      <td className="text-slate-600">{m.usuario?.nombre ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editando && (
        <ModalProducto
          producto={p}
          onCerrar={() => setEditando(false)}
          onGuardado={() => {
            qc.invalidateQueries({ queryKey: ['bodega-producto', id] });
            qc.invalidateQueries({ queryKey: ['bodega'] });
            setEditando(false);
          }}
        />
      )}
    </div>
  );
}
