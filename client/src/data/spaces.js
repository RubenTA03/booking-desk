// Showcase data for the public landing page: what each room looks like and what it offers.
// The booking data itself (capacity, rules, calendar) lives in the database; this file only adds the
// "brochure" side: photos, floor area, indicative price and texts in both languages.
// Entries are matched to resources by name. Northwind Studio is fictional and so are prices and areas.
//
// Photos: third-party pictures of real rooms under free licences, used as illustration. Every entry
// needs author, licence and source (a test checks it) and is listed in CREDITS.md and in the page footer.
// `file: null` means "no picture yet": the page shows a drawn placeholder instead.

// Every picture comes from Wikimedia Commons: author Breather (published on Unsplash), licence CC0 1.0.
// They show real rooms of that company and are used here only as illustration. slug -> [title, source page]
const SOURCES = {
  'hero': ['Large meeting room', 'https://commons.wikimedia.org/wiki/File:Large_meeting_room_(Unsplash).jpg'],
  'login': ['Cramped meeting room', 'https://commons.wikimedia.org/wiki/File:Cramped_meeting_room_(Unsplash).jpg'],
  'atlas-1': ['Bright conference room', 'https://commons.wikimedia.org/wiki/File:Bright_conference_room_(Unsplash).jpg'],
  'atlas-2': ['Neat conference room', 'https://commons.wikimedia.org/wiki/File:Neat_conference_room_(Unsplash).jpg'],
  'atlas-3': ['120 E 8th Street, Los Angeles, California', 'https://commons.wikimedia.org/wiki/File:120_E_8th_Street,_Los_Angeles,_California_(Unsplash).jpg'],
  'boreal-1': ['White conference room', 'https://commons.wikimedia.org/wiki/File:White_conference_room_(Unsplash).jpg'],
  'boreal-2': ['Succulents in conference room', 'https://commons.wikimedia.org/wiki/File:Succulents_in_conference_room_(Unsplash).jpg'],
  'boreal-3': ['White office space', 'https://commons.wikimedia.org/wiki/File:White_office_space_(Unsplash).jpg'],
  'cedar-1': ['Minimal creative interior', 'https://commons.wikimedia.org/wiki/File:Minimal_creative_interior_(Unsplash).jpg'],
  'cedar-2': ['Wooden table and chairs', 'https://commons.wikimedia.org/wiki/File:Wooden_table_and_chairs_(Unsplash).jpg'],
  'delta-1': ['Leather chairs in meeting room', 'https://commons.wikimedia.org/wiki/File:Leather_chairs_in_meeting_room_(Unsplash).jpg'],
  'delta-2': ['1731 Berkeley Avenue, Los Angeles, California', 'https://commons.wikimedia.org/wiki/File:1731_Berkeley_Avenue,_Los_Angeles,_California_(Unsplash).jpg'],
  'delta-3': ['Conference room table', 'https://commons.wikimedia.org/wiki/File:Conference_room_table_(Unsplash).jpg'],
  'echo-1': ['Minimal desk and painting', 'https://commons.wikimedia.org/wiki/File:Minimal_desk_and_painting_(Unsplash).jpg'],
  'echo-2': ['White room decoration', 'https://commons.wikimedia.org/wiki/File:White_room_decoration_(Unsplash).jpg'],
  'fjord-1': ['Minimalist meeting room', 'https://commons.wikimedia.org/wiki/File:Minimalist_meeting_room_(Unsplash).jpg'],
  'fjord-2': ['White minimal interior', 'https://commons.wikimedia.org/wiki/File:White_minimal_interior_(Unsplash).jpg'],
  'fjord-3': ['Stylish meeting room', 'https://commons.wikimedia.org/wiki/File:Stylish_meeting_room_(Unsplash).jpg'],
};

const BREATHER = { author: 'Breather', license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' };

// `credit` overrides author/licence/source/title per photo (room photos default to Breather/CC0 from SOURCES).
const photo = (file, alt, credit) => ({
  file,
  alt,
  ...(file ? { title: SOURCES[file]?.[0], source: SOURCES[file]?.[1], ...BREATHER, ...credit } : {}),
});

const LAPTOP_ALT = {
  es: 'Portátil Dell negro abierto sobre una mesa de madera, visto desde arriba',
  en: 'Open black Dell laptop on a wooden table, seen from above',
};
const LAPTOP_CREDIT = {
  title: 'Dell Latitude 7490 running Ubuntu Cinnamon 23.10',
  source: 'https://commons.wikimedia.org/wiki/File:Dell_Latitude_7490_running_Ubuntu_Cinnamon_23.10.jpg',
  author: 'Ahunt',
  license: 'CC0 1.0',
  licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  modified: true, // only resized
  width: 1600,
  height: 1502,
};

// Photos of bookable equipment, by resource name (as in shared/seed.js). Authors and licences differ, so each photo
// carries its own credit. To add one: 2 JPG (device-<slug>-800.jpg and -1600.jpg in client/public/spaces/), an entry
// here and a row in CREDITS.md. A resource without an entry keeps a photo-less card.
export const DEVICE_PHOTOS = {
  'Camera Sony ZV-1': photo('device-camera', {
    es: 'Cámara compacta Sony ZV-1 negra sobre fondo oscuro',
    en: 'Black Sony ZV-1 compact camera on a dark background',
  }, {
    title: 'Sony ZV-1 (50009804078)',
    source: 'https://commons.wikimedia.org/wiki/File:Sony_ZV-1_(50009804078).jpg',
    author: 'Henry Söderlund',
    license: 'CC BY 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
    modified: true, // only resized
    width: 1600,
    height: 1200,
  }),
  'Conference speaker CleverMic SP3': photo('device-speaker', {
    es: 'Altavoz de conferencia cuadrado gris oscuro con botones, sobre fondo blanco',
    en: 'Square dark grey conference speakerphone with buttons, on a white background',
  }, {
    title: 'Спикерфон CleverMic SP3 USB',
    source: 'https://commons.wikimedia.org/wiki/File:Спикерфон_CleverMic_SP3_USB.jpg',
    author: 'Mickle21',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    modified: true, // only resized
    width: 1600,
    height: 1066,
  }),
  'Laptop Latitude 7490 #1': photo('device-laptop', LAPTOP_ALT, LAPTOP_CREDIT),
  'Laptop Latitude 7490 #2': photo('device-laptop', LAPTOP_ALT, LAPTOP_CREDIT),
  'Projector Epson EB-U04': photo('device-projector', {
    es: 'Proyector Epson blanco visto en tres cuartos sobre fondo negro',
    en: 'White Epson projector seen from a three-quarter angle on a black background',
  }, {
    title: 'Epson EB-U04-5358',
    source: 'https://commons.wikimedia.org/wiki/File:Epson_EB-U04-5358.jpg',
    author: 'Raimond Spekking',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    modified: true, // only resized
    width: 1600,
    height: 900,
  }),
};

/** Photo of an equipment resource (matched by name), or undefined. */
export function devicePhotoFor(resourceName) {
  return DEVICE_PHOTOS[String(resourceName ?? '').trim()];
}

export const HERO_PHOTO = photo('hero', { es: 'Sala amplia con mesas largas de madera, sillas negras y mucha luz natural', en: 'Large room with long wooden tables, black chairs and plenty of daylight' });

export const AUTH_PHOTO = photo('login', { es: 'Mesa con sillas metálicas junto a un ventanal y pared de ladrillo', en: 'Table with metal chairs by a tall window and a brick wall' });

export const SPACES = [
  {
    slug: 'atlas',
    name: 'Atlas',
    hue: 222,
    capacity: 12,
    area: 38,
    floor: 3,
    pricePerHour: 45,
    features: ['screen75', 'ceilingMics', 'videoCall', 'whiteboard', 'projector'],
    tagline: { es: 'La sala grande, para consejos y presentaciones.', en: 'The big one, for board meetings and presentations.' },
    description: {
      es: 'Mesa para doce, pantalla de 75 pulgadas y micrófonos en el techo: quien se conecta desde fuera oye a toda la mesa.',
      en: 'A table for twelve, a 75-inch screen and ceiling microphones, so people joining remotely hear the whole table.',
    },
    photos: [
      photo('atlas-1', { es: 'Mesa larga blanca con sillas oscuras, pantalla en la pared y pizarras', en: 'Long white table with dark chairs, a wall screen and whiteboards' }),
      photo('atlas-2', { es: 'Mesa blanca con sillas grises bajo ventanales de marco negro', en: 'White table with grey chairs under black-framed windows' }),
      photo('atlas-3', { es: 'Esquina de la mesa junto al ventanal, con pantalla en la pared', en: 'Corner of the table by the window wall, with a screen on the wall' }),
    ],
  },
  {
    slug: 'boreal',
    name: 'Boreal',
    hue: 168,
    capacity: 6,
    area: 18,
    floor: 3,
    pricePerHour: 24,
    features: ['videoCall', 'whiteboard', 'daylight'],
    tagline: { es: 'Reuniones de equipo y entrevistas.', en: 'Team meetings and interviews.' },
    description: {
      es: 'Sala mediana y tranquila, con pizarra de pared a pared y equipo de videollamada listo para enchufar el portátil.',
      en: 'A quiet mid-size room with a wall-to-wall whiteboard and a video-call kit ready for your laptop.',
    },
    photos: [
      photo('boreal-1', { es: 'Mesa blanca con seis sillas blancas y pizarra de cristal', en: 'White table with six white chairs and a glass whiteboard' }),
      photo('boreal-2', { es: 'Tres plantas pequeñas sobre la mesa, con la pizarra al fondo', en: 'Three small plants on the table, whiteboard in the background' }),
      photo('boreal-3', { es: 'Mesa blanca con sillas blancas junto a una ventana', en: 'White table with white chairs next to a window' }),
    ],
  },
  {
    slug: 'cedar',
    name: 'Cedar',
    hue: 28,
    capacity: 4,
    area: 11,
    floor: 2,
    pricePerHour: 16,
    features: ['whiteboard', 'screen'],
    tagline: { es: 'Para resolver algo rápido entre cuatro.', en: 'For sorting something out quickly, four people.' },
    description: {
      es: 'Pequeña, junto a la zona abierta. Entras, cierras la puerta y en media hora está decidido.',
      en: 'Small, next to the open space. Walk in, close the door and it is settled in half an hour.',
    },
    photos: [
      photo('cedar-1', { es: 'Mesa redonda pequeña con cuatro sillas oscuras y cuadros en la pared', en: 'Small round table with four dark chairs and pictures on the wall' }),
      photo('cedar-2', { es: 'Detalle de una mesa de madera con sillas blancas', en: 'Close-up of a wooden table with white chairs' }),
    ],
  },
  {
    slug: 'delta',
    name: 'Delta',
    hue: 268,
    capacity: 24,
    area: 62,
    floor: 1,
    pricePerHour: 70,
    features: ['projector', 'videoCall', 'accessible', 'movableDesks'],
    tagline: { es: 'Aula de formación para 24 personas.', en: 'Training room for 24 people.' },
    description: {
      es: 'Mesas que se mueven para montar aula, U o grupos. Está en la planta 1, junto a recepción, y se entra sin escalones.',
      en: 'Movable desks for classroom, U-shape or group layouts. On floor 1 next to reception, with step-free access.',
    },
    photos: [
      photo('delta-1', { es: 'Mesas de reunión con sillones de cuero delante y pantalla al fondo', en: 'Meeting tables with leather armchairs in front and a screen at the back' }),
      photo('delta-2', { es: 'Fila de mesas con sillas negras frente a una pared de ladrillo con pizarra', en: 'Row of tables with black chairs facing a brick wall with a whiteboard' }),
      photo('delta-3', { es: 'Mesa larga oscura con sillas grises', en: 'Long dark table with grey chairs' }),
    ],
  },
  {
    slug: 'echo',
    name: 'Echo',
    hue: 350,
    capacity: 1,
    area: 2,
    floor: 2,
    pricePerHour: 6,
    features: ['quiet', 'soundproof', 'socket'],
    tagline: { es: 'Cabina insonorizada para una llamada.', en: 'Soundproof booth for one call.' },
    description: {
      es: 'Una persona, una repisa, un enchufe y silencio. Para la llamada que no quieres hacer en mitad de la sala.',
      en: 'One person, one shelf, one socket and silence. For the call you would rather not take in the open space.',
    },
    photos: [
      photo('echo-1', { es: 'Escritorio blanco contra una pared blanca con una lámina', en: 'White desk against a white wall with a print' }),
      photo('echo-2', { es: 'Rincón tranquilo con un sillón, una mesita de madera y un radiador', en: 'Quiet corner with an armchair, a small wooden table and a radiator' }),
    ],
  },
  {
    slug: 'fjord',
    name: 'Fjord',
    hue: 198,
    capacity: 8,
    area: 24,
    floor: 4,
    pricePerHour: 30,
    features: ['screen', 'videoCall', 'accessible', 'daylight', 'kitchen'],
    tagline: { es: 'La más luminosa, al lado de la cocina.', en: 'The brightest one, next to the kitchen.' },
    description: {
      es: 'Ventanal de lado a lado en la última planta y café a diez pasos. La que se pide para los talleres largos.',
      en: 'Wall-to-wall windows on the top floor and coffee ten steps away. The one people ask for when a workshop runs long.',
    },
    photos: [
      photo('fjord-1', { es: 'Mesa larga blanca con sillas oscuras frente a tres ventanas', en: 'Long white table with dark chairs facing three windows' }),
      photo('fjord-2', { es: 'Mesa larga blanca con un sofá azul al fondo', en: 'Long white table with a blue sofa in the background' }),
      photo('fjord-3', { es: 'Mesas blancas con sillas blancas, sofá al fondo y ventanas a un lado', en: 'White tables with white chairs, a sofa at the back and windows on one side' }),
    ],
  },
];

/** Showcase entry for a resource of the booking app (matched by name), or undefined. */
export function spaceFor(resourceName) {
  const key = String(resourceName ?? '').trim().toLowerCase();
  return SPACES.find((s) => s.name.toLowerCase() === key);
}

/** Every picture actually present on disk, with the space it belongs to (for the credits list). */
export function creditedPhotos() {
  const list = [];
  if (HERO_PHOTO.file) list.push({ where: 'Northwind Studio', ...HERO_PHOTO });
  if (AUTH_PHOTO.file) list.push({ where: 'Northwind Studio', ...AUTH_PHOTO });
  for (const space of SPACES) for (const p of space.photos) if (p.file) list.push({ where: space.name, ...p });
  // one credit line per file: the two laptops share a photo, so their names are joined
  for (const [name, p] of Object.entries(DEVICE_PHOTOS)) {
    if (!p.file) continue;
    const same = list.find((c) => c.file === p.file);
    if (same) same.where = `${same.where}, ${name}`;
    else list.push({ where: name, ...p });
  }
  return list;
}
