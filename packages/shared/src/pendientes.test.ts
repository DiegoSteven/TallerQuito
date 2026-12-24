import { test } from 'node:test';
import assert from 'node:assert/strict';
import { celularWhatsapp, enlaceWhatsapp, mensajeAlertaTaller, mensajeMantenimiento, mensajePendientes, notificacionTaller } from './pendientes';

test('convierte los celulares a formato internacional', () => {
  for (const t of ['0995396039', '099 539 6039', '995396039', '+593 99 539 6039', '593995396039', '+593 0995396039']) {
    assert.equal(celularWhatsapp(t), '593995396039', t);
  }
});

test('con varios números toma el primer celular', () => {
  assert.equal(celularWhatsapp('022345678 / 0995396039'), '593995396039');
  assert.equal(celularWhatsapp('0995396039 y 0981111111'), '593995396039');
});

test('sin celular no hay enlace', () => {
  for (const t of [null, undefined, '', '022345678', '09953', 'no tiene']) {
    assert.equal(celularWhatsapp(t), null);
    assert.equal(enlaceWhatsapp(t, 'hola'), null);
  }
});

const datos = {
  cliente: 'Juan Pérez',
  vehiculo: { placa: 'PBA-1234', marca: 'Mazda', modelo: 'BT-50' },
  trabajos: ['Cambiar llantas', 'Aceite de caja automática'],
};

test('el mensaje lleva cliente, vehículo, trabajos y el enlace de consulta', () => {
  const m = mensajePendientes(datos);
  assert.match(m, /^Hola Juan Pérez, le saluda Mecánica Sánchez\.\nA su Mazda BT-50 \(PBA-1234\) le quedó pendiente:\n• Cambiar llantas\n• Aceite de caja automática\n/);
  assert.match(m, /https:\/\/tecnicentrosanchez\.com\/\?placa=PBA-1234#consulta-placa$/);
  // El & y el # del mensaje no pueden cortar el enlace de WhatsApp.
  const url = new URL(enlaceWhatsapp('0995396039', m)!);
  assert.equal(url.searchParams.get('text'), m);
});

test('sin marca ni modelo dice "vehículo"', () => {
  const sinModelo = { ...datos, vehiculo: { placa: 'PBA-1234', marca: null, modelo: null } };
  assert.match(mensajePendientes(sinModelo), /A su vehículo \(PBA-1234\) le quedó pendiente/);
});

test('el mensaje de mantenimiento distingue "ya le toca" de "pronto"', () => {
  const d = { cliente: 'Juan Pérez', vehiculo: datos.vehiculo, servicio: 'Cambio de aceite' };
  assert.match(mensajeMantenimiento({ ...d, leToca: true }), /\(PBA-1234\) ya le toca: Cambio de aceite\./);
  assert.match(mensajeMantenimiento({ ...d, leToca: false }), /\(PBA-1234\) pronto le toca: Cambio de aceite\./);
});

test('la alerta del taller cuenta vehículos, recorta listas largas y cabe en Telegram', () => {
  const vehiculos = Array.from({ length: 30 }, (_, i) => ({ placa: `PBA-${1000 + i}`, marca: 'Mazda', modelo: 'BT-50' }));
  const m = mensajeAlertaTaller(
    vehiculos.flatMap((vehiculo) => (['LE_TOCA', 'PRONTO', 'PENDIENTE'] as const).map((tipo) => ({ tipo, vehiculo, trabajo: 'x'.repeat(200) }))),
    'https://app.ejemplo.com',
  );
  assert.match(m, /^🔔 30 vehículos por avisar\n/);
  assert.match(m, /… y 25 más\nhttps:\/\/app\.ejemplo\.com\/pendientes$/);
  assert.ok(m.length < 4096, String(m.length));
});

test('la notificación resume lo más urgente primero y abre la página que corresponde', () => {
  const n = (tipo: 'LE_TOCA' | 'PRONTO' | 'PENDIENTE', trabajo: string) => ({ tipo, vehiculo: datos.vehiculo, trabajo });
  const varias = notificacionTaller([n('PRONTO', 'Frenos'), n('PENDIENTE', 'Llantas'), n('LE_TOCA', 'Aceite'), n('PRONTO', 'Banda')]);
  assert.equal(varias.titulo, '1 vehículo por avisar');
  assert.equal(varias.cuerpo, 'PBA-1234 ya le toca: Aceite\nPBA-1234 quedó pendiente: Llantas\nPBA-1234 pronto le toca: Frenos\n… y 1 más');
  assert.equal(varias.url, '/recordatorios');
  assert.equal(notificacionTaller([n('PENDIENTE', 'Llantas')]).url, '/pendientes');
});
