import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api, token } from '../api';
import { Icono } from '../components/Iconos';

type Accion = 'NUEVO' | 'COMPLETA' | 'CAMBIA_DUENO';

interface VistaPrevia {
  hoja: string;
  filasLeidas: number;
  soloVerificadas: boolean;
  resumen: {
    clientesNuevos: number;
    clientesCompletados: number;
    clientesIguales: number;
    vehiculosNuevos: number;
    vehiculosCompletados: number;
    cambiosDueno: number;
    vehiculosIguales: number;
    omitidas: number;
    errores: number;
    avisos: number;
  };
  cambios: { tipo: 'CLIENTE' | 'VEHICULO'; accion: Accion; titulo: string; detalle: string; filas: number[] }[];
  avisos: { fila: number; tipo: 'OMITIDA' | 'ERROR' | 'AVISO'; texto: string }[];
}

const ACCIONES: Record<Accion, { texto: string; clase: string }> = {
  NUEVO: { texto: 'Nuevo', clase: 'bg-emerald-100 text-emerald-800' },
  COMPLETA: { texto: 'Se completa', clase: 'bg-sky-100 text-sky-800' },
  CAMBIA_DUENO: { texto: 'Cambia de dueño', clase: 'bg-amber-100 text-amber-800' },
};
const AVISOS = {
  ERROR: 'bg-red-100 text-red-800',
  AVISO: 'bg-amber-100 text-amber-800',
  OMITIDA: 'bg-slate-200 text-slate-600',
};

const aBase64 = (f: File) =>
  new Promise<string>((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] ?? '');
    r.onerror = () => mal(new Error('No se pudo leer el archivo'));
    r.readAsDataURL(f);
  });

async function descargarPlantilla() {
  const res = await fetch('/api/importaciones/plantilla', { headers: { Authorization: `Bearer ${token.get()}` } });
  if (!res.ok) return alert('No se pudo descargar la plantilla');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'plantilla_clientes_vehiculos.xlsx';
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Cargar clientes y vehículos desde Excel. Primero se ve qué va a pasar (vista previa) y solo se carga al confirmar.
 * Nunca borra ni pisa datos: crea lo nuevo y completa lo que está vacío.
 */
export function Importar() {
  const qc = useQueryClient();
  const entrada = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<{ nombre: string; base64: string } | null>(null);
  const [vista, setVista] = useState<VistaPrevia | null>(null);
  const [listo, setListo] = useState<VistaPrevia['resumen'] | null>(null);
  const [verTodo, setVerTodo] = useState(false);

  const previa = useMutation({
    mutationFn: (base64: string) => api<VistaPrevia>('/importaciones/vista-previa', { method: 'POST', body: JSON.stringify({ archivo: base64 }) }),
    onSuccess: setVista,
  });
  const cargar = useMutation({
    mutationFn: () => api<VistaPrevia['resumen']>('/importaciones', { method: 'POST', body: JSON.stringify({ archivo: archivo!.base64 }) }),
    onSuccess: (r) => {
      setListo(r);
      setVista(null);
      setArchivo(null);
      qc.invalidateQueries();
    },
  });

  const elegir = async (f: File | undefined) => {
    if (!f) return;
    setListo(null);
    setVista(null);
    const base64 = await aBase64(f);
    setArchivo({ nombre: f.name, base64 });
    previa.mutate(base64);
  };

  const r = vista?.resumen;
  const algoQueCargar = !!r && r.clientesNuevos + r.clientesCompletados + r.vehiculosNuevos + r.vehiculosCompletados + r.cambiosDueno > 0;
  const cambios = verTodo ? (vista?.cambios ?? []) : (vista?.cambios ?? []).slice(0, 60);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="eyebrow">Administración</span>
          <h1 className="page-title">Importar clientes y vehículos</h1>
          <p className="page-sub">Suba un Excel: primero verá lo que va a pasar y solo se carga cuando usted confirme.</p>
        </div>
        <button type="button" className="btn btn-borde" onClick={descargarPlantilla}>
          <Icono nombre="documento" className="h-4 w-4" />
          Descargar plantilla
        </button>
      </header>

      <section className="grid gap-3 md:grid-cols-3">
        {[
          ['1', 'Prepare el Excel', 'Use la plantilla, o la hoja "Clientes y vehículos" del Excel de verificación (ahí solo entran las filas en estado "Verificado" o "Corregido").'],
          ['2', 'Revise la vista previa', 'El sistema une los clientes por cédula o nombre y los vehículos por placa. Nada se borra ni se pisa: solo se completa lo vacío.'],
          ['3', 'Confirme', 'Se carga todo junto. Si lo sube otra vez, no se duplica.'],
        ].map(([n, t, d]) => (
          <div key={n} className="card p-4">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-marca font-display text-sm font-black text-white">{n}</span>
            <h2 className="mt-2 font-display font-extrabold text-tinta">{t}</h2>
            <p className="mt-1 text-sm text-slate-500">{d}</p>
          </div>
        ))}
      </section>

      <section
        className="card flex flex-col items-center justify-center gap-3 border-2 border-dashed border-slate-300 p-8 text-center"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          elegir(e.dataTransfer.files[0]);
        }}
      >
        <Icono nombre="importar" className="h-8 w-8 text-slate-400" />
        <p className="text-sm text-slate-600">{archivo ? <b>{archivo.nombre}</b> : 'Arrastre aquí el Excel (.xlsx) o'}</p>
        <input ref={entrada} type="file" accept=".xlsx" className="hidden" onChange={(e) => elegir(e.target.files?.[0] ?? undefined)} />
        <button type="button" className="btn btn-marca" disabled={previa.isPending} onClick={() => entrada.current?.click()}>
          {previa.isPending ? 'Leyendo…' : archivo ? 'Elegir otro archivo' : 'Elegir archivo'}
        </button>
        {previa.error && <p className="text-sm font-semibold text-red-700">{previa.error.message}</p>}
      </section>

      {listo && (
        <section className="card border-emerald-300 bg-emerald-50 p-5">
          <h2 className="font-display text-lg font-black text-emerald-900">Listo, se cargó la cartera</h2>
          <p className="mt-1 text-sm text-emerald-900">
            {listo.clientesNuevos} clientes nuevos, {listo.clientesCompletados} completados · {listo.vehiculosNuevos} vehículos nuevos, {listo.vehiculosCompletados} completados
            {listo.cambiosDueno ? `, ${listo.cambiosDueno} con cambio de dueño` : ''}.
          </p>
        </section>
      )}

      {vista && r && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Numero titulo="Clientes nuevos" valor={r.clientesNuevos} nota={`${r.clientesCompletados} existentes se completan · ${r.clientesIguales} sin cambios`} />
            <Numero titulo="Vehículos nuevos" valor={r.vehiculosNuevos} nota={`${r.vehiculosCompletados} se completan · ${r.vehiculosIguales} sin cambios`} />
            <Numero titulo="Cambian de dueño" valor={r.cambiosDueno} nota="revíselos abajo" alerta={r.cambiosDueno > 0} />
            <Numero
              titulo="Filas que no entran"
              valor={r.errores + r.omitidas}
              nota={`${r.errores} con error${vista.soloVerificadas ? ` · ${r.omitidas} sin verificar` : ''} · ${r.avisos} avisos`}
              alerta={r.errores > 0}
            />
          </section>
          <p className="text-sm text-slate-500">
            Hoja leída: <b>{vista.hoja}</b> · {vista.filasLeidas} filas{vista.soloVerificadas && ' · solo entran las filas "Verificado" o "Corregido"'}
          </p>

          {!!vista.cambios.length && (
            <section className="card overflow-hidden">
              <div className="card-head">
                <h2 className="card-title">Lo que se va a cargar</h2>
                <span className="text-sm text-slate-500">{vista.cambios.length} cambios</span>
              </div>
              <div className="overflow-x-auto">
                <table className="tabla min-w-[640px]">
                  <thead>
                    <tr>
                      <th>Qué</th>
                      <th>Cliente / vehículo</th>
                      <th>Detalle</th>
                      <th className="text-right">Fila(s) del Excel</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cambios.map((c, i) => (
                      <tr key={i} className="fila">
                        <td className="whitespace-nowrap">
                          <span className="mr-1.5 text-xs font-bold uppercase text-slate-400">{c.tipo === 'CLIENTE' ? 'Cliente' : 'Vehículo'}</span>
                          <span className={`chip ${ACCIONES[c.accion].clase}`}>{ACCIONES[c.accion].texto}</span>
                        </td>
                        <td className="font-semibold text-tinta">{c.titulo}</td>
                        <td className="text-slate-600">{c.detalle || '—'}</td>
                        <td className="text-right text-slate-500">{c.filas.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {vista.cambios.length > 60 && !verTodo && (
                <button type="button" className="w-full border-t border-slate-100 py-3 text-sm font-semibold text-marca hover:bg-slate-50" onClick={() => setVerTodo(true)}>
                  Ver los {vista.cambios.length} cambios
                </button>
              )}
            </section>
          )}

          {!!vista.avisos.filter((a) => a.tipo !== 'OMITIDA').length && (
            <section className="card overflow-hidden">
              <div className="card-head">
                <h2 className="card-title">Revisar en el Excel</h2>
                <span className="text-sm text-slate-500">Corrija estas filas y vuelva a subir el archivo</span>
              </div>
              <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {vista.avisos
                  .filter((a) => a.tipo !== 'OMITIDA')
                  .map((a, i) => (
                    <li key={i} className="flex items-center gap-3 px-5 py-2 text-sm">
                      <span className="w-16 shrink-0 font-semibold text-slate-500">Fila {a.fila}</span>
                      <span className={`chip shrink-0 ${AVISOS[a.tipo]}`}>{a.tipo === 'ERROR' ? 'No entra' : 'Aviso'}</span>
                      <span className="text-slate-700">{a.texto}</span>
                    </li>
                  ))}
              </ul>
            </section>
          )}

          <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur">
            {cargar.error && <p className="mr-auto text-sm font-semibold text-red-700">{cargar.error.message}</p>}
            {!algoQueCargar && <p className="mr-auto text-sm text-slate-500">No hay nada nuevo que cargar en este archivo.</p>}
            <button
              type="button"
              className="btn btn-borde"
              onClick={() => {
                setVista(null);
                setArchivo(null);
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-marca"
              disabled={!algoQueCargar || cargar.isPending}
              onClick={() => confirm(`¿Cargar ${r.clientesNuevos} clientes y ${r.vehiculosNuevos} vehículos nuevos, y completar los existentes?`) && cargar.mutate()}
            >
              {cargar.isPending ? 'Cargando…' : 'Confirmar y cargar'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Numero({ titulo, valor, nota, alerta }: { titulo: string; valor: number; nota: string; alerta?: boolean }) {
  return (
    <div className={`card p-4 ${alerta ? 'border-amber-300 bg-amber-50/60' : ''}`}>
      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{titulo}</span>
      <span className={`mt-1 block font-display text-3xl font-black ${alerta ? 'text-amber-800' : 'text-tinta'}`}>{valor}</span>
      <span className="block text-xs text-slate-500">{nota}</span>
    </div>
  );
}
