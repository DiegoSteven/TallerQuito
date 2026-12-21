import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, token } from '../api';
import { useAuth } from '../auth';
import { fechaHora, type Orden } from '../tipos';
import { Icono } from './Iconos';

const MAX_FOTOS = 20;

/**
 * Reduce la foto en el celular antes de subirla: una foto de cámara (3–5 MB) queda en ≈300 KB a 1600 px,
 * más una miniatura de ≈30 KB para la galería. Así el servidor y los respaldos no se llenan.
 */
async function reducir(archivo: File): Promise<{ imagen: string; miniatura: string }> {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const lienzo = (max: number, calidad: number) => {
      const escala = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * escala);
      c.height = Math.round(img.naturalHeight * escala);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', calidad);
    };
    return { imagen: lienzo(1600, 0.8), miniatura: lienzo(400, 0.7) };
  } catch {
    throw new Error(`"${archivo.name}" no es una foto que se pueda abrir`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Las fotos son privadas: se piden con el token y se muestran desde la memoria del navegador. */
function FotoProtegida({ ruta, alt, className }: { ruta: string; alt: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let url: string | null = null;
    let vigente = true;
    fetch(`/api${ruta}`, { headers: { Authorization: `Bearer ${token.get()}` } })
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => {
        url = URL.createObjectURL(b);
        if (vigente) setSrc(url);
      })
      .catch(() => vigente && setError(true));
    return () => {
      vigente = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [ruta]);
  if (error) return <div className={`flex items-center justify-center bg-slate-100 text-xs text-slate-400 ${className}`}>No se pudo cargar</div>;
  if (!src) return <div className={`animate-pulse bg-slate-100 ${className}`} />;
  return <img src={src} alt={alt} className={className} />;
}

type Foto = Orden['fotos'][number];

/** Galería de miniaturas. Sin `editable` solo se ven (p. ej. lo que el cliente revisa antes de firmar). */
export function FotosOrden({ orden, editable = false }: { orden: Orden; editable?: boolean }) {
  const { usuario } = useAuth();
  const qc = useQueryClient();
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const [abierta, setAbierta] = useState<Foto | null>(null);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fotos = orden.fotos;
  const firma = orden.firmas.at(0);
  const base = `/ordenes/${orden.id}/fotos`;

  const puedeBorrar = (f: Foto) =>
    usuario?.rol === 'DUENO' ||
    (f.subidaPorId === usuario?.id && orden.estado === 'ABIERTA' && !(firma && new Date(f.creadoEn) <= new Date(firma.firmadaEn)));

  async function subir(lista: FileList | null) {
    const archivos = Array.from(lista ?? []);
    if (!archivos.length) return;
    setError(null);
    const lugar = MAX_FOTOS - fotos.length;
    if (archivos.length > lugar) setError(`Máximo ${MAX_FOTOS} fotos por orden: se suben solo ${Math.max(0, lugar)}.`);
    try {
      for (const [i, archivo] of archivos.slice(0, lugar).entries()) {
        setSubiendo(`Subiendo ${i + 1} de ${Math.min(archivos.length, lugar)}…`);
        await api(base, { method: 'POST', body: JSON.stringify(await reducir(archivo)) });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubiendo(null);
      if (camara.current) camara.current.value = '';
      if (galeria.current) galeria.current.value = '';
      await qc.invalidateQueries({ queryKey: ['orden'] });
    }
  }

  async function borrar(f: Foto) {
    if (!confirm('¿Borrar esta foto?')) return;
    try {
      await api(`${base}/${f.id}`, { method: 'DELETE' });
      setAbierta(null);
      await qc.invalidateQueries({ queryKey: ['orden'] });
    } catch (e) {
      alert((e as Error).message);
    }
  }

  const puedeSubir = editable && orden.estado !== 'ANULADA' && fotos.length < MAX_FOTOS;

  return (
    <div>
      {fotos.length > 0 ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {fotos.map((f, i) => (
            <button key={f.id} type="button" onClick={() => setAbierta(f)} className="overflow-hidden rounded-xl border border-slate-200 transition hover:opacity-90">
              <FotoProtegida ruta={`${base}/${f.id}?min=1`} alt={`Foto ${i + 1}`} className="aspect-square w-full object-cover" />
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm italic text-slate-400">Sin fotos.</p>
      )}

      {editable && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {/* capture: en el celular abre directo la cámara trasera */}
          <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => subir(e.target.files)} />
          <input ref={galeria} type="file" accept="image/*" multiple className="hidden" onChange={(e) => subir(e.target.files)} />
          <button type="button" className="btn btn-marca btn-sm" disabled={!puedeSubir || !!subiendo} onClick={() => camara.current?.click()}>
            <Icono nombre="imagen" className="h-4 w-4" />
            Tomar foto
          </button>
          <button type="button" className="btn btn-borde btn-sm" disabled={!puedeSubir || !!subiendo} onClick={() => galeria.current?.click()}>
            Subir de la galería
          </button>
          <span className="text-xs text-slate-500">
            {subiendo ?? `${fotos.length} de ${MAX_FOTOS}`}
          </span>
        </div>
      )}
      {error && <p className="mt-2 text-sm font-semibold text-red-700">{error}</p>}

      {abierta && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3" role="dialog" aria-modal="true" onClick={() => setAbierta(null)}>
          <div className="flex items-center gap-3 text-sm text-slate-300" onClick={(e) => e.stopPropagation()}>
            <span className="mr-auto">
              {fechaHora(abierta.creadoEn)}
              {abierta.subidaPor && ` · ${abierta.subidaPor.nombre}`}
            </span>
            {editable && puedeBorrar(abierta) && (
              <button type="button" className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white" onClick={() => borrar(abierta)}>
                Borrar
              </button>
            )}
            <button type="button" className="rounded-lg bg-white/15 px-3 py-1.5 font-semibold text-white" onClick={() => setAbierta(null)}>
              Cerrar
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center pt-3">
            <FotoProtegida ruta={`${base}/${abierta.id}`} alt="Foto del vehículo" className="max-h-full max-w-full object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
