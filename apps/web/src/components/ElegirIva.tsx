/** Pregunta si a los valores se les aumenta el IVA. Sin respuesta no hay nada marcado. */
export function ElegirIva({ valor, onChange, porcentaje }: { valor: boolean | null; onChange: (conIva: boolean) => void; porcentaje: number }) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="¿Con IVA o sin IVA?">
      {[
        { conIva: false, texto: 'Sin IVA' },
        { conIva: true, texto: `Más IVA ${porcentaje}%` },
      ].map((o) => (
        <button
          key={o.texto}
          type="button"
          role="radio"
          aria-checked={valor === o.conIva}
          onClick={() => onChange(o.conIva)}
          className={`btn ${valor === o.conIva ? 'btn-marca' : 'btn-borde'}`}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}
