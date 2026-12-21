import { useMutation, useQueryClient } from '@tanstack/react-query';
import { clausulaAutorizacion, LIENZO_FIRMA, svgFirma, trazoFirma, validarFirma, type PuntoFirma, type TrazosFirma } from '@taller/shared';
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { api } from '../api';
import { km, type Orden } from '../tipos';
import { FotosOrden } from './FotosOrden';
import { Modal } from './Modal';
import { Checklist, Combustible, DiagramaCarroceria } from './Recepcion';

/** Recuadro donde se firma con el dedo, lápiz o mouse. */
function RecuadroFirma({ trazos, onChange }: { trazos: TrazosFirma; onChange: (f: (t: TrazosFirma) => TrazosFirma) => void }) {
  /** Dedo que está firmando: si apoyan la mano u otro dedo, no se mezcla. */
  const dedo = useRef<number | null>(null);

  const punto = (svg: SVGSVGElement, e: { clientX: number; clientY: number }): PuntoFirma => {
    const r = svg.getBoundingClientRect();
    const dentro = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)));
    return [dentro(((e.clientX - r.left) / r.width) * LIENZO_FIRMA.w, LIENZO_FIRMA.w), dentro(((e.clientY - r.top) / r.height) * LIENZO_FIRMA.h, LIENZO_FIRMA.h)];
  };

  const empezar = (e: PointerEvent<SVGSVGElement>) => {
    if (dedo.current !== null || e.button !== 0) return;
    dedo.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = punto(e.currentTarget, e);
    onChange((t) => [...t, [p]]);
  };
  const mover = (e: PointerEvent<SVGSVGElement>) => {
    if (e.pointerId !== dedo.current) return;
    const juntos = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const nuevos = (juntos.length ? juntos : [e.nativeEvent]).map((x) => punto(e.currentTarget, x));
    onChange((t) => {
      const trazo = [...t[t.length - 1]];
      for (const p of nuevos) {
        const u = trazo[trazo.length - 1];
        if (Math.hypot(p[0] - u[0], p[1] - u[1]) >= 2) trazo.push(p);
      }
      return [...t.slice(0, -1), trazo];
    });
  };
  const terminar = (e: PointerEvent<SVGSVGElement>) => {
    if (e.pointerId === dedo.current) dedo.current = null;
  };

  return (
    <svg
      viewBox={`0 0 ${LIENZO_FIRMA.w} ${LIENZO_FIRMA.h}`}
      className="block w-full cursor-crosshair touch-none select-none rounded-xl border-2 border-dashed border-slate-300 bg-white"
      role="img"
      aria-label="Recuadro para la firma del cliente"
      onPointerDown={empezar}
      onPointerMove={mover}
      onPointerUp={terminar}
      onPointerCancel={terminar}
    >
      <line x1={50} y1={230} x2={550} y2={230} stroke="#cbd5e1" strokeWidth={2} />
      {trazos.length === 0 && (
        <text x={300} y={150} textAnchor="middle" fontSize={24} fill="#94a3b8">
          Firme aquí con el dedo
        </text>
      )}
      <g fill="none" stroke="#1e3a8a" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">
        {trazos.map((t, i) => (
          <path key={i} d={trazoFirma(t)} />
        ))}
      </g>
    </svg>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 font-display text-[11px] font-extrabold uppercase tracking-[0.14em] text-marca">{titulo}</h3>
      {children}
    </section>
  );
}

/** Lo que el cliente revisa antes de firmar: cómo deja el vehículo y la autorización del talonario. */
export function FirmarEnPantalla({ orden, onCerrar }: { orden: Orden; onCerrar: () => void }) {
  const qc = useQueryClient();
  // Copia fija: si alguien edita la orden mientras el cliente firma, lo que ve no cambia y la API rechaza la firma.
  const [o] = useState(orden);
  const [trazos, setTrazos] = useState<TrazosFirma>([]);
  const [error, setError] = useState<string | null>(null);
  const c = o.cliente ?? o.vehiculo.cliente;

  const firmar = useMutation({
    mutationFn: () => api<Orden>(`/ordenes/${o.id}/firma`, { method: 'POST', body: JSON.stringify({ trazos, actualizadoEn: o.actualizadoEn }) }),
    onSuccess: async () => {
      await qc.invalidateQueries();
      onCerrar();
    },
    onError: (e: Error) => {
      setError(e.message);
      void qc.invalidateQueries();
    },
  });

  return (
    <Modal
      titulo="Así deja su vehículo"
      subtitulo={`${o.vehiculo.placa} · ${[o.vehiculo.marca, o.vehiculo.modelo, o.vehiculo.color].filter(Boolean).join(' ')} · ${km(o.kilometraje)} km`}
      ancho="max-w-3xl"
      textoGuardar="Aceptar y firmar"
      guardando={firmar.isPending}
      error={error}
      onCerrar={onCerrar}
      onGuardar={() => {
        const problema = validarFirma(trazos);
        setError(problema);
        if (!problema) firmar.mutate();
      }}
    >
      <div className="space-y-5">
        {o.motivo && (
          <Seccion titulo="Lo que pide el cliente">
            <p className="text-sm">{o.motivo}</p>
          </Seccion>
        )}
        <Seccion titulo="Lo que trae el vehículo">
          <Checklist valor={o.recepcion ?? {}} />
        </Seccion>
        <Seccion titulo="Combustible">
          <Combustible valor={o.combustible} />
        </Seccion>
        <Seccion titulo="Golpes y rayones">
          <DiagramaCarroceria carroceria={o.carroceria ?? 'AUTO'} marcas={o.danios ?? []} />
        </Seccion>
        {o.fotos.length > 0 && (
          <Seccion titulo="Fotos">
            <FotosOrden orden={o} />
          </Seccion>
        )}
        <Seccion titulo="Autorización del cliente">
          <div className="space-y-2 rounded-xl bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-700">
            {clausulaAutorizacion(c.nombre, c.cedulaRuc).map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </Seccion>
        <Seccion titulo={`Firma de ${c.nombre}`}>
          <RecuadroFirma
            trazos={trazos}
            onChange={(f) => {
              setError(null);
              setTrazos(f);
            }}
          />
          <button type="button" className="btn btn-borde btn-sm mt-2" disabled={trazos.length === 0} onClick={() => setTrazos([])}>
            Borrar y firmar de nuevo
          </button>
        </Seccion>
      </div>
    </Modal>
  );
}

/** Dibujo de una firma ya guardada. */
export function VerFirma({ trazos }: { trazos: TrazosFirma }) {
  return <div className="h-24 w-full max-w-xs [&>svg]:h-full [&>svg]:w-full" role="img" aria-label="Firma del cliente" dangerouslySetInnerHTML={{ __html: svgFirma(trazos) }} />;
}
