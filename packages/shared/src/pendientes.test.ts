import { test } from 'node:test';
import assert from 'node:assert/strict';
import { celularWhatsapp, enlaceWhatsapp, mensajeMantenimiento, mensajePendientes } from './pendientes';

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

test('mantenimiento: ya le toca o pronto; sin marca ni modelo dice "vehículo"', () => {
  const sinModelo = { ...datos, vehiculo: { placa: 'PBA-1234', marca: null, modelo: null } };
  assert.match(mensajeMantenimiento(sinModelo), /A su vehículo \(PBA-1234\) ya le toca/);
  assert.match(mensajeMantenimiento(datos, true), /pronto le toca/);
});
