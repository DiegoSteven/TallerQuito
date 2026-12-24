import { enlaceWhatsapp } from '@taller/shared';
import { IconoWhatsApp } from './Iconos';

/** Abre el chat del cliente con el mensaje escrito; la persona lo revisa y lo envía. */
export function BotonWhatsApp({ telefono, mensaje }: { telefono: string | null; mensaje: string }) {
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
