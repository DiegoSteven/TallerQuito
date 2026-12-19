// Consolidado definitivo de la cartera (solo lo 100% seguro) a partir del Excel de verificación.
// Uso (desde apps/api):
//   node prisma/consolidar-cartera.js "../../VERIFICACION MIGRACION TECNICENTRO SANCHEZ.xlsx" "../../CARTERA DEFINITIVA - Tecnicentro Sanchez.xlsx"
// El Excel que sale se carga en el sistema con Importar → Cartera (vista previa y luego aplicar).
const ExcelJS = require(require.resolve('exceljs', { paths: [process.cwd()] }));
const val = (v) => (v && typeof v === 'object' && !(v instanceof Date) ? v.result ?? v.text ?? v.richText?.map((t) => t.text).join('') ?? null : v);
const s = (v) => { const t = String(val(v) ?? '').replace(/\s+/g, ' ').trim(); return t === '' ? null : t; };

// ---------- Decisiones (cada una con su porqué) ----------

// Clientes que ENTRAN: nombre del Excel de verificación → nombre final.
const NOMBRE = {
  'Agustín Calisto': 'Agustín Calisto', 'Alejandro Bermeo': 'Alejandro Bermeo', 'Alex Monteros': 'Alex Monteros',
  'Alex Quezada': 'Alex Quezada', 'Alfredo Reyes': 'Alfredo Reyes', 'Alvaro Burgos': 'Álvaro Burgos',
  'Ana Cristina Cruz': 'Ana Cristina Cruz', 'Andres Elizalde': 'Andrés Elizalde', 'Angel Paguai': 'Ángel Paguai',
  'Bruno Segura': 'Bruno Segura', 'Carlos Alvarez': 'Carlos Álvarez', 'Carlos Coello': 'Carlos Coello',
  'Carlos Noboa': 'Carlos Noboa', 'Carmen Velez': 'Carmen Vélez', 'Catalina Ricaurte': 'Catalina Ricaurte',
  'Cecilia Mino': 'Cecilia Mino', 'Cristina Pillapa': 'Cristina Pillapa', 'Daniel Bolanos': 'Daniel Bolaños',
  'Daniel Peña': 'Daniel Peña', 'Daniela Serrano': 'Daniela Serrano', 'Danilo Boscheti': 'Danilo Boschetti',
  'Danny Quimbiulco': 'Danny Quimbiulco', 'David Davila': 'David Dávila', 'David Lara': 'David Lara',
  'Diana Granda': 'Diana Granda', 'Diego Aguirre': 'Diego Aguirre', 'Edgar Flores': 'Edgar Flores',
  'Edison Maya': 'Edison Maya', 'Ernesto Pillajo': 'Ernesto Pillajo', 'Esteban Vega': 'Esteban Vega',
  'Fabian Arellano': 'Fabián Arellano', 'Felipe Loaiza': 'Felipe Loaiza', 'Franklin Mendez': 'Franklin Méndez',
  'Freddy Hinojosa': 'Freddy Hinojosa', 'Gabriela Murillo': 'Gabriela Murillo', 'Gabriela Sanchez': 'Gabriela Sánchez',
  'Gonzalo Freire': 'Gonzalo Freire', 'Guido Llaguna': 'Guido Llaguna', 'Guillermo Guarderas': 'Guillermo Guarderas',
  'Guillermo Maldonado': 'Guillermo Maldonado', 'Guillermo Molina': 'Guillermo Molina', 'Hector Paz y Mino': 'Héctor Paz y Miño',
  'Janeth Carpio': 'Janeth Carpio', 'Javier Martinez': 'Javier Martínez', 'Javier Rivadeneira': 'Javier Rivadeneira',
  'Joaquin Rodriguez': 'Joaquín Rodríguez', 'Jorge Diaz': 'Jorge Díaz', 'Jorge Donoso': 'Jorge Donoso',
  'Jorge Moreta': 'Jorge Moreta', 'Jose Cando': 'José Cando', 'Juan Carlos Tamay Rivera': 'Juan Carlos Tamay Rivera',
  'Juan Carlos Torres': 'Juan Carlos Torres', 'Juan Luis Quezada': 'Juan Luis Quezada', 'Juan Pablo Velasco': 'Juan Pablo Velasco',
  'Juan Sebastián Paredes': 'Juan Sebastián Paredes', 'Julio Ennin': 'Julio Ennin', 'Las Magníficas S.A.': 'Las Magníficas S.A.',
  'Luis Orbe': 'Luis Orbe', 'Luis Rojas': 'Luis Rojas', 'Luis Vera': 'Luis Vera', 'Manrique Misquero': 'Manrique Misquero',
  'Manuel Gallardo': 'Manuel Gallardo', 'Marcelo Salazar': 'Marcelo Salazar', 'María Clara Pérez': 'María Clara Pérez',
  'Maria Garcia': 'María García', 'Marianela Torres': 'Marianela Torres', 'Mauricio Arias': 'Mauricio Arias',
  'Miguel Cataña': 'Miguel Cataña', 'Nelson Lastra': 'Nelson Lastra', 'Ocar Morillo': 'Oscar Morillo',
  'Omar Mesias': 'Omar Mesías', 'Pablo Arias': 'Pablo Arias', 'Padre Brayan': 'Padre Brayan', 'Palfarma': 'Palfarma',
  'Patricio Ponce': 'Patricio Ponce', 'Patricio Vela': 'Patricio Vela', 'Paulina Almeida': 'Paulina Almeida',
  'Pedro Calisto': 'Pedro Calisto', 'Procook S.A.': 'Procook S.A.', 'Rafael Benitez': 'Rafael Benítez',
  'Rafael Katz': 'Rafael Katz', 'Rafael Maldonado': 'Rafael Maldonado', 'Ramiro Miranda': 'Ramiro Miranda',
  'Ramiro Vinueza': 'Ramiro Vinueza', 'Ramón Solano': 'Ramón Solano', 'Ricardo Lara': 'Ricardo Lara',
  'Ricardo Luzuriaga': 'Ricardo Luzuriaga', 'Rivasan': 'Rivasan', 'Roberto Rubio': 'Roberto Rubio',
  'Roberto Ulloa': 'Roberto Ulloa', 'Rodrigo Chcaiza': 'Rodrigo Chicaiza', 'Rodrigo Chicaiza': 'Rodrigo Chicaiza',
  'Ronal Contreras': 'Ronal Contreras', 'Santiago Molina': 'Santiago Molina', 'Santiago Rivadeneira': 'Santiago Rivadeneira',
  'Sofia Naranjo del Pozo': 'Sofía Naranjo del Pozo', 'Sonia Bermeo': 'Sonia Bermeo', 'Vinicio Valarezo': 'Vinicio Valarezo',
  'Wagner Saldaña': 'Wagner Saldaña', 'Walter Sango': 'Walter Sango', 'William Calero': 'William Calero',
  'William Torres': 'William Torres', 'Wolf Borchaers': 'Wolf Borchaers', 'Xavier Monge': 'Xavier Monge',
  // Dueña del JAC PAE4676 (C.I. y teléfono en la orden 719); en el Excel figuraba "Marco" (solo nombre de pila).
  'Marco': 'Martha Aguaiza',
};

// Placas que NO entran aunque su cliente sí (con motivo).
const PLACA_FUERA = {
  PCY8440: 'Placa poco legible en la orden escaneada 603 y no aparece en otra fuente',
  PDG9707: 'Placa poco legible en la orden escaneada 752 y no aparece en otra fuente',
  XBJ0083: 'Placa poco legible en la orden escaneada 723 (formato antiguo de 3 números)',
  XBB4771: 'Placa poco legible en la orden escaneada 716 y no aparece en otra fuente',
  XBM0500: 'Placa poco legible en la orden escaneada 754 (formato antiguo de 3 números)',
  TBT6248: 'Es el mismo Great Wall que TBF6248 (escrito así 2 veces en el Excel); la escaneada 576 se leyó mal',
  PGB: 'Placa incompleta en la orden escaneada 755 (solo "PGB")',
};

// Vehículo → dueño cuando lo trajeron varias personas (se queda con quien más veces lo trajo).
const DUENO_PLACA = { GPP0482: 'Danilo Boschetti', PAE4676: 'Martha Aguaiza' };

// Datos de cliente que el Excel de verificación no traía o traía mal.
const DATOS_CLIENTE = {
  'Martha Aguaiza': { cedulaRuc: '0301546461', telefono: '0998201558' },
  // Teléfonos de la hoja TRABAJOS PENDIENTES del Balance: mismo nombre exacto (escrito a máquina).
  'Álvaro Burgos': { telefono: '0999785071' },
  'Ángel Paguai': { telefono: '0987980972' },
  'Diana Granda': { telefono: '0993706909' },
  'Luis Orbe': { telefono: '0995202314' },
  'Walter Sango': { telefono: '0991393136' },
  // Último dígito del teléfono poco claro en la orden 761: no se carga el teléfono.
  'Wagner Saldaña': { telefono: null },
};

// Año y km de TRABAJOS PENDIENTES (placa exacta, escrito a máquina).
const DATOS_VEHICULO = {
  PFQ0284: { anio: 2006 }, PYQ0928: { anio: 2002 }, TBK7086: { anio: 2023, modelo: 'Polo' },
  GPP0482: { anio: 2007 }, PDJ1797: { anio: 2019 },
};

// Modelos con faltas de ortografía evidentes.
const MODELO = {
  Sparck: 'Spark', Xtreil: 'X-Trail', Kits: 'Kicks', 'Lund Crucer': 'Land Cruiser', Pantfinder: 'Pathfinder',
  Dayssey: 'Odyssey', 'Kian Picanto': 'Picanto', Runer: '4Runner', Almero: 'Almera', Wrangle: 'Wrangler',
  Triblazer: 'Trailblazer', 'New Berthe': 'New Beetle', Newgol: 'Gol', Explore: 'Explorer', Amaro: 'Amarok',
  'Gran Vitara': 'Grand Vitara', Tida: 'Tiida', 'Rav4 4 5P': 'RAV4', Rav4: 'RAV4', 'Escape Ac': 'Escape',
  'D-max': 'D-Max', 'Giron Sz': 'Grand Vitara SZ', 'Grea Well': null, 'Guillermo Maldonado': null,
  'Hyndai Santa Fe': 'Santa Fe', Aclive: null, 'Karry Q22': 'Q22', 'X-Trail Classic': 'X-Trail Classic',
  'Wingle 7 AC': 'Wingle 7', HFC6601K1: 'HFC6601K1',
};
const MARCA_POR_PLACA = { XBA6784: 'Hyundai', PDY1933: 'Karry', TBF6248: 'Great Wall', XBA5499: 'Chevrolet' };

// Quienes NO entran (aparecen en las fuentes pero no hay certeza). Se listan para verificar en el papel.
const FUERA_CLIENTE = {
  Alfonso: 'Solo nombre de pila ("Ing. Alfonso"). Vehículos: Nissan Sentra PCF6210 (orden 729) y Chery Tiggo 2 (722, 741)',
  Carla: 'Solo nombre de pila. Chevrolet Sail PCP6557 (Excel, orden 189)',
  Cristina: 'Es Cristina Pillapa (mismo Picanto rojo); la orden 567 no trae placa: no añade nada',
  Danilo: 'Es Danilo Boschetti (Almera blanco, orden 625 sin placa): no añade nada',
  'Doctor Wilmer': 'Sin apellido, sin placa y sin teléfono (Nissan Qashqai, órdenes 721 y 759)',
  Jimmy: 'Solo nombre de pila. Chery Tiggo 2 PDS3947 (órdenes 561 y 577)',
  Marcelo: 'Solo nombre de pila. Ford Explorer PJU0301 (orden 717, placa poco legible)',
  Walter: 'Nombre dudoso ("¿Walle/Walter?"). Mitsubishi Montero GKZ0485 (órdenes 685 y 690)',
  Wilmer: 'Solo nombre de pila. Nissan X-Trail PCX3205 (Excel). ¿Es el "Doctor Wilmer"?',
  Soria: 'Nombre dudoso ("Srta. Soria (¿?)"). Su teléfono 0998323093 es el de "SRTA. ALEXANDRA" en Trabajos pendientes. VW Beetle PCT4979 (orden 640)',
  'María Clara': 'Es María Clara Pérez (orden 635 sin placa): no añade nada',
  'Pbe3457': 'En el Excel el cliente es una placa (PBE3457, Chevrolet Vitara, orden 325): falta el nombre',
  'Gido Moguno': 'Nombre poco claro en la orden 731 (¿Guido?). Nissan Sentra sin placa, tel. 0994120052',
  'Gio Paredes': 'Nombre dudoso ("Ing. Gab/Gio Paredes"). Mercedes S400 PBX6998 (757) y 260E PPC0486 (735, placa poco legible)',
  'Gonzalo Cobo': 'Placa poco legible y única fuente (VW Golf PTF0864, orden 746)',
  'Hugo Vásconez': 'Placa poco legible y única fuente (Chevrolet Corsa PKQ0048, orden 727)',
  'Alex Vargas': 'Placa poco legible y única fuente (Ford Fiesta PQA0343, orden 737)',
  'Javier Monge': '¿Es Xavier Monge? VW Amarok XBB9783 (orden 726). Si es él, se agrega a Xavier Monge',
  'José Vera': 'Sin placa y sin teléfono (Chevrolet Aveo Family, orden 758). ¿Es el mismo Aveo de Luis Vera PCA9644?',
  'Julio Purancajas': 'Nombre y placa poco legibles (VW Santana PNA0605, orden 607)',
  'Ligia Merino': 'Nombre y placa dudosos (Mercedes-Benz PHD0495, orden 599)',
  'María Eugenia Cobo': 'Placa poco legible y única fuente (Nissan X-Trail PDA8417, orden 739)',
  'María Paz': 'Sin placa y sin teléfono (VW Voyage, orden 763)',
  'Mario Molina': 'Nombre y placa dudosos (Ford Escape PBD5129, orden 594). Ojo: Guillermo Molina tiene una Ford PBD5109',
  'Nelson Ramos': 'En la orden 572 también aparece "Juan Carlos Robles": no se sabe quién es el cliente. Tel. 0959108200',
  'Óptica Los Ceibos': 'Sin placa segura: su Vitara aparece como PCC1772 y PPC1772 (la PPC1772 también la trajo Eduardo Terán)',
  'Ramon Sonano': '¿Es Ramón Solano (otro Toyota)? Toyota PWW0918 (Excel, orden 377)',
  'Renato Boschetti': 'Trajo una vez el Almera GPP0482, que queda a nombre de Danilo Boschetti (lo trajo 3 veces)',
  'Roberto Herrera': 'Apellido dudoso ("Herrera (¿Cabrera?)"). C.I. 1701767335, tel. 0998100083, Hyundai Tucson PCB6789 (orden 569)',
};

// Clientes del Excel viejo que nunca entraron al consolidado (placa dudosa o sin placa).
const FUERA_EXTRA = [
  ['Eduardo Terán', 'Placa dudosa PPC1772 (Chevrolet Vitara): la misma placa, o una a 1 letra, está a nombre de Óptica Los Ceibos', 'Excel viejo, orden 16'],
  ['Daniel Clavijo', 'Placa escrita de dos formas: PBV4714 y PVB4714 (Renault Koleos)', 'Excel viejo, órdenes 129 y 172'],
  ['Consuelo Freire', 'Honda CR-V PCQ7220, a 1 letra de la PCQ7720 de Gonzalo Freire (¿el mismo carro?)', 'Excel viejo, orden 247'],
  ['Gonzalo Freire (Honda CR-V)', 'Placa PCQ7720 vs PCQ7220 (Consuelo Freire). Gonzalo sí entra con su Great Wall OBC1606', 'Excel viejo, órdenes 154 y 464'],
  ['Pedro Sosa', 'Placa escrita ADC0170 y ADC0179 (Chevrolet Trooper). Tel. 0983770621 en Trabajos pendientes', 'Excel viejo, órdenes 208, 299, 304, 387'],
  ['Gilberto Zambrano', 'Placa escrita PDH5495 y PDM5495 (Changan)', 'Excel viejo, órdenes 251 y 275'],
  ['Ecomove', 'Placas PBN1684 y PBN1686: ¿dos vehículos o uno mal escrito?', 'Excel viejo, órdenes 346 y 347'],
  ['Susana Cordero', 'Sin placa y sin teléfono (Toyota Corolla)', 'Excel viejo, orden 192'],
  ['Diego Romo', 'Sin placa y sin teléfono (VW clásico)', 'Excel viejo, orden 205'],
  ['Darwin Falconi', 'Sin placa y sin teléfono (Chevrolet Aveo)', 'Excel viejo, orden 257'],
  ['Cristina Saneta', 'Sin placa y sin teléfono (Chevrolet S2)', 'Excel viejo, orden 185'],
  ['Inteforec', 'Sin placa ni vehículo', 'Excel viejo, orden 328'],
  ['Freddy Cáceres', 'Trajo la Pathfinder PDD6549 de Sonia Bermeo (queda a nombre de ella)', 'Excel viejo, orden 159'],
  ['Paola Moreta', 'Trajo el Picanto PDD6150 de Sonia Bermeo (queda a nombre de ella)', 'Excel viejo, orden 315'],
  ['(sin nombre) Toyota Fortuner PBW6464', '¿Es la Fortuner PBW6469 de Daniel Peña? Revisar el último dígito', 'Escaneada 615'],
  ['(sin nombre) Chery Tiggo PDD5878', 'Orden sin cliente. ¿Es el Tiggo de "Ing. Alfonso" (PDD5874)?', 'Escaneada 738'],
  ['(sin nombre) Chevrolet Spark GT PDI8585', 'Orden sin nombre del cliente', 'Escaneada 760'],
  ['(sin nombre) Toyota Hilux TCV0051', 'Orden sin cliente ni trabajos', 'Escaneada 736'],
];

// ---------- Proceso ----------
(async () => {
  const [entrada, salida] = process.argv.slice(2);
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.readFile(entrada);
  const hoja = libro.getWorksheet('Clientes y vehículos');
  const filas = [];
  hoja.eachRow((r, n) => {
    if (n < 2) return;
    const c = (i) => s(r.getCell(i).value);
    filas.push({
      n, nombre: c(1), cedula: c(2), telefono: c(3), email: c(4), direccion: c(5), placa: c(6), marca: c(7), modelo: c(8),
      anio: c(9), color: c(10), cilindraje: c(11), km: c(12), fuente: c(14), revisar: c(15) ?? '',
    });
  });

  const clientes = new Map(); // nombre final → datos
  const vehiculos = new Map(); // placa → datos
  const fuera = []; // [quién, motivo, dónde]
  const usados = new Set();

  for (const f of filas) {
    const final = f.nombre ? NOMBRE[f.nombre] : null;
    if (!final) continue;
    usados.add(f.nombre);
    const c = clientes.get(final) ?? { nombre: final, cedulaRuc: null, telefono: null, email: null, direccion: null, fuentes: new Set() };
    if (f.nombre !== 'Marco') {
      c.cedulaRuc ??= f.cedula; c.telefono ??= f.telefono; c.email ??= f.email; c.direccion ??= f.direccion;
    }
    c.fuentes.add(f.fuente);
    clientes.set(final, c);

    if (!f.placa) continue; // las filas sin placa no añaden vehículo
    if (PLACA_FUERA[f.placa]) {
      fuera.push([`${final}: ${[f.marca, f.modelo].filter(Boolean).join(' ')} ${f.placa}`, PLACA_FUERA[f.placa], f.fuente]);
      continue;
    }
    const modeloOrig = f.modelo;
    const modelo = modeloOrig != null && Object.prototype.hasOwnProperty.call(MODELO, modeloOrig) ? MODELO[modeloOrig] : modeloOrig;
    const anioDudoso = /Años distintos/.test(f.revisar);
    const kmDudoso = /km baja/.test(f.revisar);
    vehiculos.set(f.placa, {
      placa: f.placa,
      dueno: DUENO_PLACA[f.placa] ?? final,
      marca: MARCA_POR_PLACA[f.placa] ?? f.marca,
      modelo,
      anio: anioDudoso ? null : f.anio ? Number(f.anio) : null,
      color: f.color,
      cilindraje: f.cilindraje,
      km: kmDudoso ? null : f.km ? Number(f.km) : null,
      fuente: f.fuente,
      notas: [anioDudoso && 'año no se carga (las órdenes dicen años distintos)', kmDudoso && 'km no se carga (baja entre órdenes)'].filter(Boolean).join(' · '),
    });
  }
  // Martha Aguaiza solo existe por el JAC.
  for (const [nombre, datos] of Object.entries(DATOS_CLIENTE)) {
    const c = clientes.get(nombre);
    if (c) Object.assign(c, datos);
  }
  for (const [placa, datos] of Object.entries(DATOS_VEHICULO)) if (vehiculos.has(placa)) Object.assign(vehiculos.get(placa), datos);

  // Quien queda sin vehículo y sin C.I./teléfono no es un dato funcional.
  for (const c of clientes.values()) {
    const tieneVehiculo = [...vehiculos.values()].some((v) => v.dueno === c.nombre);
    if (!tieneVehiculo && !c.cedulaRuc && !c.telefono) {
      clientes.delete(c.nombre);
      fuera.push([c.nombre, 'Sin vehículo seguro, sin C.I. y sin teléfono', [...c.fuentes].join(' · ')]);
    }
  }

  // Nombres del Excel que no entraron.
  const vistos = new Set();
  for (const f of filas) {
    const clave = f.nombre ?? `(sin nombre) fila ${f.n}`;
    if (usados.has(f.nombre) || vistos.has(clave)) continue;
    vistos.add(clave);
    if (!f.nombre) continue; // las sin nombre van en FUERA_EXTRA
    if (!FUERA_CLIENTE[f.nombre]) throw new Error(`Falta decidir: ${f.nombre}`);
    fuera.push([f.nombre, FUERA_CLIENTE[f.nombre], f.fuente]);
  }
  fuera.push(...FUERA_EXTRA);

  // Comprobaciones
  for (const v of vehiculos.values()) if (!clientes.has(v.dueno)) throw new Error(`Vehículo ${v.placa} sin cliente ${v.dueno}`);
  const placas = [...vehiculos.keys()];
  if (new Set(placas).size !== placas.length) throw new Error('Placas repetidas');

  // ---------- Excel de salida ----------
  const out = new ExcelJS.Workbook();
  const titulo = (h) => {
    h.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    h.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC8102E' } };
    h.views = [{ state: 'frozen', ySplit: 1 }];
  };
  const listaClientes = [...clientes.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const listaVehiculos = [...vehiculos.values()];

  const hr = out.addWorksheet('Resumen');
  // Hoja importable: mismas columnas que la plantilla del sistema (Importar → Cartera).
  const hc = out.addWorksheet('Clientes y vehículos');
  hc.columns = [
    { header: 'Cliente', key: 'nombre', width: 30 }, { header: 'C.I. / RUC', key: 'cedulaRuc', width: 16 },
    { header: 'Teléfono', key: 'telefono', width: 13 }, { header: 'Correo', key: 'email', width: 26 },
    { header: 'Dirección', key: 'direccion', width: 26 }, { header: 'Placa', key: 'placa', width: 11 },
    { header: 'Marca', key: 'marca', width: 14 }, { header: 'Modelo', key: 'modelo', width: 16 },
    { header: 'Año', key: 'anio', width: 7 }, { header: 'Color', key: 'color', width: 10 },
    { header: 'Cilindraje', key: 'cilindraje', width: 10 }, { header: 'Km', key: 'km', width: 10 },
    { header: 'De dónde sale', key: 'fuente', width: 44 }, { header: 'Nota', key: 'notas', width: 50 },
  ];
  for (const c of listaClientes) {
    const vs = listaVehiculos.filter((v) => v.dueno === c.nombre).sort((a, b) => a.placa.localeCompare(b.placa));
    if (vs.length === 0) hc.addRow({ ...c, fuente: [...c.fuentes].join(' · '), notas: 'Cliente sin vehículo seguro (se carga por su C.I./teléfono)' });
    for (const v of vs) hc.addRow({ ...c, ...v, nombre: c.nombre });
  }
  hc.getColumn('telefono').numFmt = '@';
  hc.getColumn('cedulaRuc').numFmt = '@';
  titulo(hc);

  const hf = out.addWorksheet('No entran (verificar)');
  hf.columns = [{ header: 'Quién / qué', key: 'q', width: 44 }, { header: 'Por qué no entra', key: 'm', width: 90 }, { header: 'Dónde mirarlo', key: 'd', width: 40 }];
  // Página del PDF de cada orden escaneada, para ubicarla rápido.
  const pagina = new Map();
  libro.getWorksheet('Órdenes escaneadas 2025-26').eachRow((r, n) => {
    if (n < 2 || /Duplicada/i.test(s(r.getCell(26).value) ?? '')) return;
    pagina.set(String(val(r.getCell(1).value)), String(val(r.getCell(2).value)));
  });
  const conPagina = (q, m, d) => {
    if (!/Escanead/.test(d)) return d;
    const ords = [...new Set(`${q} ${m} ${d}`.match(/\b[5-7]\d{2}\b/g) ?? [])].filter((o) => pagina.has(o));
    return ords.length ? `${d} · PDF pág. ${ords.map((o) => `${pagina.get(o)} (orden ${o})`).join(', ')}` : d;
  };
  fuera.forEach(([q, m, d]) => hf.addRow({ q, m, d: conPagina(q, m, d) }));
  hf.getColumn('d').width = 60;
  titulo(hf);

  const conTel = listaClientes.filter((c) => c.telefono).length;
  hr.columns = [{ header: 'Concepto', key: 'c', width: 60 }, { header: 'Cantidad', key: 'n', width: 12 }];
  [
    ['Clientes que se cargan', listaClientes.length],
    ['  · con teléfono', conTel],
    ['  · con C.I./RUC', listaClientes.filter((c) => c.cedulaRuc).length],
    ['  · sin vehículo (entran por C.I. o teléfono)', listaClientes.filter((c) => !listaVehiculos.some((v) => v.dueno === c.nombre)).length],
    ['Vehículos que se cargan', listaVehiculos.length],
    ['  · con km', listaVehiculos.filter((v) => v.km).length],
    ['Casos que NO entran (hoja "No entran (verificar)")', fuera.length],
  ].forEach(([c, n]) => hr.addRow({ c, n }));
  titulo(hr);

  await out.xlsx.writeFile(salida);
  console.log({ clientes: listaClientes.length, conTel, vehiculos: listaVehiculos.length, fuera: fuera.length });
})().catch((e) => { console.error('✖', e.message); process.exit(1); });
