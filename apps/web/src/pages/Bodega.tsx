import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UNIDADES_PRODUCTO } from '@taller/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { Icono } from '../components/Iconos';
import { Campo, Modal, oNulo, Paginador } from '../components/Modal';
import { cantidad, dinero, ESTADOS_STOCK, fechaCorta, type Producto } from '../tipos';
import { useDebounce } from './Clientes';

const POR_PAGINA = 25;
type Filtro = '' | 'BAJO' | 'NEGATIVO';

const VACIO = { codigo: '', nombre: '', marca: '', categoria: '', unidad: 'unidad', precioVenta: '', stockMinimo: '', ubicacion: '' };
type Formulario = typeof VACIO;
const decimal = (v: string) => v.replace(',', '.').replace(/[^\d.]/g, '');

interface Resumen {
  productos: number;
  valorStock: number;
  bajoMinimo: number;
  negativos: number;
  ventaRepuestos: number;
  costoRepuestos: number;
  gananciaRepuestos: number;
}

interface EscritoAMano {
  descripcion: string;
  veces: number;
  cantidad: number;
  precioPromedio: number | null;
  ultimaVez: string;
}

/** Formulario de repuesto (crear / editar). Lo usan la lista de bodega y la ficha del repuesto. */
export function ModalProducto({
  producto,
  inicial,
  onCerrar,
  onGuardado,
}: {
  producto: Producto | null;
  inicial?: Partial<Formulario>;
  onCerrar: () => void;
  onGuardado: (p: Producto) => void;
}) {
  const [f, setF] = useState<Formulario>(() =>
    producto
      ? {
          codigo: producto.codigo ?? '',
          nombre: producto.nombre,
          marca: producto.marca ?? '',
          categoria: producto.categoria ?? '',
          unidad: producto.unidad,
          precioVenta: String(Number(producto.precioVenta)),
          stockMinimo: String(Number(producto.stockMinimo)),
          ubicacion: producto.ubicacion ?? '',
        }
      : { ...VACIO, ...inicial },
  );
  const [error, setError] = useState<string | null>(null);

  const guardar = useMutation({
    mutationFn: () => {
      const cuerpo = {
        codigo: oNulo(f.codigo),
        nombre: f.nombre.trim(),
        marca: oNulo(f.marca),
        categoria: oNulo(f.categoria),
        unidad: f.unidad,
        precioVenta: Number(f.precioVenta) || 0,
        stockMinimo: Number(f.stockMinimo) || 0,
        ubicacion: oNulo(f.ubicacion),
      };
      return producto
        ? api<Producto>(`/bodega/productos/${producto.id}`, { method: 'PATCH', body: JSON.stringify(cuerpo) })
        : api<Producto>('/bodega/productos', { method: 'POST', body: JSON.stringify(cuerpo) });
    },
    onSuccess: onGuardado,
    onError: (e: Error) => setError(e.message.includes('codigo') ? 'Ya existe otro repuesto con ese código' : e.message),
  });

  return (
    <Modal
      titulo={producto ? `Editar: ${producto.nombre}` : 'Nuevo repuesto'}
      subtitulo={producto ? undefined : 'El stock entra con una compra o con el inventario físico.'}
      onCerrar={onCerrar}
      onGuardar={() => guardar.mutate()}
      guardando={guardar.isPending}
      error={error}
      ancho="max-w-xl"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Nombre *" className="sm:col-span-2">
          <input className="input" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required minLength={2} autoFocus placeholder="Ej: Aceite 20W50 galón" />
        </Campo>
        <Campo etiqueta="Código">
          <input className="input" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} placeholder="Opcional" />
        </Campo>
        <Campo etiqueta="Marca">
          <input className="input" value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value })} placeholder="Ej: Valvoline" />
        </Campo>
        <Campo etiqueta="Categoría">
          <input className="input" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} placeholder="Aceites, Filtros, Frenos…" />
        </Campo>
        <Campo etiqueta="Unidad">
          <select className="input" value={f.unidad} onChange={(e) => setF({ ...f, unidad: e.target.value })}>
            {UNIDADES_PRODUCTO.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Precio de venta ($)">
          <input className="input" inputMode="decimal" value={f.precioVenta} onChange={(e) => setF({ ...f, precioVenta: decimal(e.target.value) })} placeholder="0.00" />
        </Campo>
        <Campo etiqueta="Stock mínimo">
          <input className="input" inputMode="decimal" value={f.stockMinimo} onChange={(e) => setF({ ...f, stockMinimo: decimal(e.target.value) })} placeholder="Ej: 5" />
        </Campo>
        <Campo etiqueta="Ubicación en bodega" className="sm:col-span-2">
          <input className="input" value={f.ubicacion} onChange={(e) => setF({ ...f, ubicacion: e.target.value })} placeholder="Ej: Estante A, nivel 2" />
        </Campo>
      </div>
      <p className="mt-3 text-xs text-slate-500">Con el stock en el mínimo o debajo, aparece en "Comprar pronto".</p>
    </Modal>
  );
}

/** Bodega: lista de repuestos con su stock. El dueño ve además costos, márgenes y el valor de la bodega. */
export function Bodega() {
  const { usuario } = useAuth();
  const esDueno = usuario?.rol === 'DUENO';
  const puedeEditar = usuario?.rol !== 'MECANICO';
  const qc = useQueryClient();
  const navegar = useNavigate();

  const [texto, setTexto] = useState('');
  const q = useDebounce(texto.trim());
  const [filtro, setFiltro] = useState<Filtro>('');
  const [pagina, setPagina] = useState(1);
  useEffect(() => setPagina(1), [q, filtro]);

  const lista = useQuery({
    queryKey: ['bodega', q, filtro, pagina],
    queryFn: () =>
      api<{ total: number; datos: Producto[] }>(
        `/bodega/productos?pagina=${pagina}&porPagina=${POR_PAGINA}${q ? `&q=${encodeURIComponent(q)}` : ''}${filtro ? `&estado=${filtro}` : ''}`,
      ),
    placeholderData: keepPreviousData,
  });
  const resumen = useQuery({ queryKey: ['bodega-resumen'], queryFn: () => api<Resumen>('/bodega/productos/resumen'), enabled: esDueno });
  const aMano = useQuery({ queryKey: ['bodega-a-mano'], queryFn: () => api<EscritoAMano[]>('/bodega/productos/escritos-a-mano'), enabled: esDueno });

  const [editando, setEditando] = useState<{ producto: Producto | null; inicial?: Partial<Formulario> } | null>(null);
  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ['bodega'] });
    qc.invalidateQueries({ queryKey: ['bodega-resumen'] });
    qc.invalidateQueries({ queryKey: ['bodega-a-mano'] });
    qc.invalidateQueries({ queryKey: ['bodega-buscar'] });
  };

  const productos = lista.data?.datos ?? [];
  const FILTROS: { valor: Filtro; texto: string }[] = [
    { valor: '', texto: 'Todos' },
    { valor: 'BAJO', texto: 'Comprar pronto' },
    { valor: 'NEGATIVO', texto: 'En negativo' },
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="eyebrow">Bodega</span>
          <h1 className="page-title">Repuestos en bodega</h1>
          <p className="page-sub">Lo que se usa en las órdenes desde bodega se descuenta solo. Los repuestos escritos a mano no mueven stock.</p>
        </div>
        {puedeEditar && (
          <div className="flex flex-wrap gap-2">
            <Link to="/bodega/compras" className="btn btn-borde">
              <Icono nombre="compras" className="h-4 w-4" />
              Registrar compra
            </Link>
            <button type="button" className="btn btn-marca" onClick={() => setEditando({ producto: null })}>
              <Icono nombre="mas" className="h-4 w-4" />
              Nuevo repuesto
            </button>
          </div>
        )}
      </header>

      {esDueno && resumen.data && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Indicador titulo="Valor de la bodega" valor={dinero(resumen.data.valorStock)} nota={`${resumen.data.productos} repuestos, a costo promedio`} />
          <Indicador
            titulo="Comprar pronto"
            valor={String(resumen.data.bajoMinimo)}
            nota="en el mínimo o agotados"
            alerta={resumen.data.bajoMinimo > 0}
            onClick={() => setFiltro('BAJO')}
          />
          <Indicador
            titulo="En negativo"
            valor={String(resumen.data.negativos)}
            nota="usados sin compra registrada"
            alerta={resumen.data.negativos > 0}
            onClick={() => setFiltro('NEGATIVO')}
          />
          <Indicador
            titulo="Ganancia en repuestos"
            valor={dinero(resumen.data.gananciaRepuestos)}
            nota={`venta ${dinero(resumen.data.ventaRepuestos)} · costo ${dinero(resumen.data.costoRepuestos)}`}
          />
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Icono nombre="buscar" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-10" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre, código o marca…" />
        </div>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {FILTROS.map((x) => (
            <button
              key={x.valor}
              type="button"
              onClick={() => setFiltro(x.valor)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${filtro === x.valor ? 'bg-white text-tinta shadow-sm' : 'text-slate-500 hover:text-tinta'}`}
            >
              {x.texto}
            </button>
          ))}
        </div>
      </div>

      <section className="card overflow-hidden">
        {lista.isLoading ? (
          <p className="p-6 text-center text-sm text-slate-500">Cargando…</p>
        ) : !productos.length ? (
          <p className="p-8 text-center text-sm text-slate-500">
            {q || filtro ? 'No hay repuestos con ese filtro.' : 'La bodega está vacía. Cree los repuestos y cárguelos con una compra o con el inventario físico.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className={`tabla ${esDueno ? 'min-w-[900px]' : 'min-w-[640px]'}`}>
              <thead>
                <tr>
                  <th>Repuesto</th>
                  <th>Ubicación</th>
                  <th className="text-right">Stock</th>
                  <th className="text-right">Mínimo</th>
                  <th className="text-right">Precio venta</th>
                  {esDueno && <th className="text-right">Costo prom.</th>}
                  {esDueno && <th className="text-right">Margen</th>}
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {productos.map((p) => (
                  <tr key={p.id} className="fila cursor-pointer" onClick={() => navegar(`/bodega/${p.id}`)}>
                    <td>
                      <span className="font-semibold text-tinta">{p.nombre}</span>
                      <span className="block text-xs text-slate-500">{[p.codigo, p.marca, p.categoria].filter(Boolean).join(' · ') || '—'}</span>
                    </td>
                    <td className="text-slate-600">{p.ubicacion ?? '—'}</td>
                    <td className={`text-right font-bold ${Number(p.stock) < 0 ? 'text-red-700' : 'text-tinta'}`}>
                      {cantidad(p.stock)} <span className="text-xs font-normal text-slate-500">{p.unidad}</span>
                    </td>
                    <td className="text-right text-slate-600">{cantidad(p.stockMinimo)}</td>
                    <td className="text-right">{dinero(p.precioVenta)}</td>
                    {esDueno && <td className="text-right text-slate-600">{dinero(p.costoPromedio ?? 0)}</td>}
                    {esDueno && (
                      <td className={`text-right ${p.margen != null && p.margen < 15 ? 'font-semibold text-red-700' : 'text-slate-600'}`}>
                        {p.margen == null ? '—' : `${p.margen.toFixed(0)}%`}
                      </td>
                    )}
                    <td>
                      <span className={`chip ${ESTADOS_STOCK[p.estadoStock].clase}`}>{ESTADOS_STOCK[p.estadoStock].texto}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Paginador pagina={pagina} porPagina={POR_PAGINA} total={lista.data?.total ?? 0} onPagina={setPagina} />
      </section>

      {esDueno && !!aMano.data?.length && (
        <section className="card overflow-hidden">
          <div className="card-head">
            <div>
              <h2 className="card-title">Repuestos que se escriben a mano en las órdenes</h2>
              <p className="text-sm text-slate-500">
                Los más usados. Si conviene tenerlos en bodega, créelos aquí; las órdenes viejas no cambian.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="tabla min-w-[640px]">
              <thead>
                <tr>
                  <th>Como lo escriben</th>
                  <th className="text-right">Veces</th>
                  <th className="text-right">Cantidad</th>
                  <th className="text-right">Precio promedio</th>
                  <th>Última vez</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {aMano.data.slice(0, 15).map((r) => (
                  <tr key={r.descripcion} className="fila">
                    <td className="font-semibold text-tinta">{r.descripcion}</td>
                    <td className="text-right">{r.veces}</td>
                    <td className="text-right text-slate-600">{cantidad(r.cantidad)}</td>
                    <td className="text-right">{r.precioPromedio == null ? '—' : dinero(r.precioPromedio)}</td>
                    <td className="text-slate-600">{fechaCorta(r.ultimaVez)}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn-borde btn-sm"
                        onClick={() =>
                          setEditando({
                            producto: null,
                            inicial: { nombre: r.descripcion, precioVenta: r.precioPromedio ? String(r.precioPromedio) : '' },
                          })
                        }
                      >
                        <Icono nombre="mas" className="h-3.5 w-3.5" />
                        Crear repuesto
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {editando && (
        <ModalProducto
          producto={editando.producto}
          inicial={editando.inicial}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            refrescar();
            setEditando(null);
          }}
        />
      )}
    </div>
  );
}

function Indicador({ titulo, valor, nota, alerta, onClick }: { titulo: string; valor: string; nota: string; alerta?: boolean; onClick?: () => void }) {
  const Contenedor = onClick ? 'button' : 'div';
  return (
    <Contenedor
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`card p-4 text-left ${onClick ? 'transition hover:border-marca/40' : ''} ${alerta ? 'border-amber-300 bg-amber-50/60' : ''}`}
    >
      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{titulo}</span>
      <span className={`mt-1 block font-display text-2xl font-black ${alerta ? 'text-amber-800' : 'text-tinta'}`}>{valor}</span>
      <span className="block text-xs text-slate-500">{nota}</span>
    </Contenedor>
  );
}
