// @ts-check
/**
 * Opcional: vincula las alertas también con Telegram: muestra el chat de quienes le escribieron al bot y envía una prueba.
 *
 *   Desarrollo:  pnpm --filter @taller/api telegram
 *   VPS:         docker compose exec api node prisma/telegram.js
 *
 * Necesita TELEGRAM_BOT_TOKEN. Si ya está TELEGRAM_CHAT_IDS, envía un mensaje de prueba a cada uno.
 */
const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const chats = (process.env.TELEGRAM_CHAT_IDS ?? '').split(',').map((c) => c.trim()).filter(Boolean);

/** @param {string} metodo @param {object} [datos] */
async function telegram(metodo, datos = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${metodo}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos),
    signal: AbortSignal.timeout(15_000),
  });
  const r = await res.json();
  if (!r.ok) throw new Error(`Telegram respondió: ${r.description}`);
  return r.result;
}

async function main() {
  if (!token) throw new Error('Falta TELEGRAM_BOT_TOKEN en el .env (lo entrega @BotFather al crear el bot).');

  const vistos = new Map();
  for (const u of await telegram('getUpdates')) {
    const c = u.message?.chat;
    if (c) vistos.set(c.id, c.title ?? [c.first_name, c.last_name].filter(Boolean).join(' '));
  }
  console.log(vistos.size ? '\nLe escribieron al bot (últimas 24 h):' : '\nNadie le ha escrito al bot en las últimas 24 h: abra el bot en Telegram y toque Iniciar.');
  for (const [id, nombre] of vistos) console.log(`  ${id}  ${nombre}`);

  if (!chats.length) return console.log('\nPonga el número del chat en TELEGRAM_CHAT_IDS (varios separados por coma), reinicie la API y ejecute esto otra vez.\n');
  for (const chat_id of chats) {
    await telegram('sendMessage', { chat_id, text: '✅ Alertas del taller vinculadas. Cada mañana a las 8:00 le recordaremos a qué clientes avisar.' });
    console.log(`✔ Prueba enviada a ${chat_id}`);
  }
}

main().catch((e) => {
  console.error(`\n✖ ${e.message}\n`);
  process.exitCode = 1;
});
