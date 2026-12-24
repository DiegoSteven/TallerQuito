// Recibe las notificaciones del sistema aunque la página esté cerrada. No guarda nada en caché.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  const { titulo, cuerpo, url } = e.data.json();
  e.waitUntil(self.registration.showNotification(titulo, { body: cuerpo, icon: '/icono-192.png', lang: 'es', data: { url } }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  // Siempre en ventana nueva: si hay una orden a medio llenar en otra pestaña, no se pierde.
  e.waitUntil(self.clients.openWindow(e.notification.data.url));
});
