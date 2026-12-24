import { AvisosService } from './avisos.module';

const vehiculo = { id: 1, placa: 'PBA-1234', marca: 'Mazda', modelo: 'BT-50', cliente: { nombre: 'Juan Pérez', telefono: '0995396039' } };

function preparar(env: Record<string, string> = { TELEGRAM_BOT_TOKEN: 'secreto', TELEGRAM_CHAT_IDS: '11, 22', APP_URL: 'https://app.ejemplo.com' }, equipos = 0) {
  const mantenimiento = { vehiculo, cliente: vehiculo.cliente, tipoServicio: { id: 2, nombre: 'Cambio de aceite' }, ultimo: { fecha: new Date('2026-06-01') }, recordatorio: { estado: 'PRONTO' } };
  const trabajos = [
    { id: 7, descripcion: 'Cambiar llantas', orden: { estado: 'CERRADA' } },
    { id: 8, descripcion: 'Revisar frenos', orden: { estado: 'ABIERTA' } },
  ];
  const enviarATodos = jest.fn(async () => equipos);
  const svc = new AvisosService(
    { get: (k: string) => env[k] } as never,
    { listar: async () => [mantenimiento] } as never,
    { listar: async () => [{ vehiculo, trabajos }] } as never,
    { enviarATodos } as never,
  );
  return { svc, enviarATodos };
}

describe('AvisosService', () => {
  const hoy = new Date('2026-12-24T13:00:00Z');
  let fetchMock: jest.SpyInstance;
  const responder = (...estados: number[]) => estados.forEach((status) => fetchMock.mockResolvedValueOnce(new Response('{}', { status })));

  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async () => new Response('{}'));
  });
  afterEach(() => jest.restoreAllMocks());

  it('avisa a todos los chats, sin datos personales ni carros que siguen en el taller', async () => {
    const { svc } = preparar();
    expect(await svc.enviar(hoy)).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const { text } = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(text).toContain('Cambiar llantas');
    expect(text).not.toMatch(/Juan|0995396039|Revisar frenos/);
  });

  it('lo repite cada día mientras siga sin resolverse, por el navegador y por Telegram', async () => {
    const { svc, enviarATodos } = preparar(undefined, 1);
    expect(await svc.enviar(hoy)).toBe(2);
    expect(await svc.enviar(new Date('2026-12-25T13:00:00Z'))).toBe(2);
    expect(enviarATodos).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('si un chat falla, igual llega al otro; si fallan todos, lo dice', async () => {
    const { svc } = preparar();
    responder(200, 403);
    expect(await svc.enviar(hoy)).toBe(2);
    responder(500, 403);
    expect(await svc.enviar(hoy)).toBe(0);
  });

  it('sin Telegram avisa solo por el navegador', async () => {
    const { svc, enviarATodos } = preparar({}, 1);
    expect(await svc.enviar(hoy)).toBe(2);
    expect(JSON.stringify(enviarATodos.mock.calls)).not.toMatch(/Juan|0995396039/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
