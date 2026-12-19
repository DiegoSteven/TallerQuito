import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useDebounce } from '../pages/Clientes';
import { cantidad, ESTADOS_STOCK, type Producto } from '../tipos';
import { Icono } from './Iconos';

/**
 * Buscador de repuestos de bodega (por nombre, código o marca).
 * Al elegir uno llama a onElegir; no guarda nada por sí mismo.
 */
export function BuscarProducto({
  onElegir,
  placeholder = 'Buscar en bodega…',
  autoFocus,
}: {
  onElegir: (p: Producto) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [texto, setTexto] = useState('');
  const [abierto, setAbierto] = useState(false);
  const q = useDebounce(texto.trim(), 250);
  const caja = useRef<HTMLDivElement>(null);

  const res = useQuery({
    queryKey: ['bodega-buscar', q],
    queryFn: () => api<{ datos: Producto[] }>(`/bodega/productos?porPagina=8${q ? `&q=${encodeURIComponent(q)}` : ''}`),
    enabled: abierto,
  });

  useEffect(() => {
    const fuera = (e: MouseEvent) => caja.current && !caja.current.contains(e.target as Node) && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, []);

  const elegir = (p: Producto) => {
    onElegir(p);
    setTexto('');
    setAbierto(false);
  };

  return (
    <div ref={caja} className="relative">
      <Icono nombre="bodega" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        className="input pl-9"
        value={texto}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onFocus={() => setAbierto(true)}
        onChange={(e) => {
          setTexto(e.target.value);
          setAbierto(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setAbierto(false);
          if (e.key === 'Enter') {
            e.preventDefault();
            const primero = res.data?.datos[0];
            if (primero) elegir(primero);
          }
        }}
      />
      {abierto && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {res.isLoading ? (
            <p className="px-3 py-2.5 text-sm text-slate-500">Buscando…</p>
          ) : !res.data?.datos.length ? (
            <p className="px-3 py-2.5 text-sm text-slate-500">{q ? `No hay "${q}" en bodega.` : 'La bodega está vacía.'}</p>
          ) : (
            res.data.datos.map((p) => (
              <button
                key={p.id}
                type="button"
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50"
                onClick={() => elegir(p)}
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-tinta">{p.nombre}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {[p.codigo, p.marca, `$${Number(p.precioVenta).toFixed(2)}`].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className={`chip shrink-0 ${ESTADOS_STOCK[p.estadoStock].clase}`}>
                  {cantidad(p.stock)} {p.unidad}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
