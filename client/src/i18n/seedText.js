// The demo data (shared/seed.js) is written in English and stored as is. When the interface is in
// Spanish, these maps translate exactly those demo strings at display time, so each language reads
// consistently. Anything a person typed themselves is shown untouched.
const ES = {
  'Floor 3 · North wing': 'Planta 3 · Ala norte',
  'Floor 2 · Open space': 'Planta 2 · Espacio abierto',
  'Floor 1 · Reception': 'Planta 1 · Recepción',
  'Floor 2 · Phone booths': 'Planta 2 · Cabinas telefónicas',
  'Floor 4 · South wing': 'Planta 4 · Ala sur',
  'IT desk · Floor 1': 'Mesa de TI · Planta 1',
  'Marketing · Floor 2': 'Marketing · Planta 2',
  'Main meeting room with a 75" screen and ceiling microphones.': 'Sala de reuniones principal con pantalla de 75" y micrófonos de techo.',
  'Medium room for team meetings and interviews.': 'Sala mediana para reuniones de equipo y entrevistas.',
  'Small room for quick syncs.': 'Sala pequeña para reuniones rápidas.',
  'Training room. Step-free access from reception.': 'Aula de formación. Acceso sin escalones desde recepción.',
  'Single phone booth for calls.': 'Cabina individual para llamadas.',
  'Bright room next to the kitchen.': 'Sala luminosa junto a la cocina.',
  'Closed for renovation.': 'Cerrada por reformas.',
  'Portable projector with HDMI and USB-C adapters.': 'Proyector portátil con adaptadores HDMI y USB-C.',
  'Loaner laptop for visitors and repairs.': 'Portátil de préstamo para visitas y reparaciones.',
  'Speakerphone for rooms without ceiling microphones.': 'Altavoz con micrófono para salas sin micrófonos de techo.',
  'Compact camera for recording talks and events.': 'Cámara compacta para grabar charlas y eventos.',
  'Projector Epson EB-U04': 'Proyector Epson EB-U04',
  'Laptop Latitude 7490 #1': 'Portátil Latitude 7490 n.º 1',
  'Laptop Latitude 7490 #2': 'Portátil Latitude 7490 n.º 2',
  'Conference speaker CleverMic SP3': 'Altavoz de conferencia CleverMic SP3',
  'Camera Sony ZV-1': 'Cámara Sony ZV-1',
  'Weekly team sync': 'Reunión semanal de equipo',
  'Client call': 'Llamada con cliente',
  'Sprint planning': 'Planificación del sprint',
  'Design review': 'Revisión de diseño',
  '1:1': 'Reunión 1:1',
  Interview: 'Entrevista',
  'Onboarding session': 'Sesión de incorporación',
  'Budget review': 'Revisión de presupuesto',
  Retrospective: 'Retrospectiva',
  Workshop: 'Taller',
  'Demo rehearsal': 'Ensayo de la demo',
  'IT support visit': 'Visita de soporte TI',
  'Equipment loan': 'Préstamo de equipo',
  'Team stand-up (weekly)': 'Reunión diaria de equipo (semanal)',
  'Recurring every Monday.': 'Se repite todos los lunes.',
};

const TAGS_ES = {
  projector: 'proyector', 'video-call': 'videollamada', whiteboard: 'pizarra', accessible: 'accesible', quiet: 'silenciosa',
  screen: 'pantalla', portable: 'portátil', hdmi: 'HDMI', loaner: 'préstamo', windows: 'Windows', usb: 'USB',
  bluetooth: 'Bluetooth', video: 'vídeo',
};

export const SEED_TEXT_ES = ES;
export const TAGS_TEXT_ES = TAGS_ES;

/** Demo text in the interface language (unknown text is returned unchanged). */
export function seedText(lang, text) {
  return lang === 'es' && typeof text === 'string' ? (Object.hasOwn(ES, text) ? ES[text] : text) : text;
}

/** Feature tag label in the interface language. */
export function tagLabel(lang, tag) {
  return lang === 'es' && Object.hasOwn(TAGS_ES, tag) ? TAGS_ES[tag] : tag;
}
