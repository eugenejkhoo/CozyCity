/**
 * The cities and their neighbourhoods: one per city, each a small bounded
 * diorama (a circle about 1.3 km across), chosen for low-rise streets full of
 * life and for how well they're mapped in OpenStreetMap. You can zoom and
 * tilt inside it, but not wander off.
 */

export type ThemeId = 'singapore' | 'tokyo' | 'sydney' | 'newyork' | 'shanghai';

/** Things about a neighbourhood that its cultural details hang off (see culture/). */
export type AreaTag =
  | 'chinatown'
  | 'little-india'
  | 'zoo'
  | 'river'
  | 'harbour'
  | 'beach'
  | 'lanterns'
  | 'temple-town'
  | 'sakura'
  | 'jacaranda'
  | 'bright-lights'
  | 'brownstones'
  | 'plane-trees'
  | 'nightlife';

export interface Area {
  id: string;
  name: string;
  /** One line about what to look out for. */
  blurb: string;
  lng: number;
  lat: number;
  /** Radius of the diorama in metres. */
  radius: number;
  zoom: number;
  pitch: number;
  bearing: number;
  tags: AreaTag[];
}

export interface City {
  id: string;
  name: string;
  theme: ThemeId;
  /** Seasons are flipped in the south. */
  south: boolean;
  areas: Area[];
}

const A = (id: string, name: string, blurb: string, lng: number, lat: number, tags: AreaTag[], o: Partial<Area> = {}): Area => ({
  id,
  name,
  blurb,
  lng,
  lat,
  radius: 650,
  zoom: 18.4,
  pitch: 55,
  bearing: 0,
  tags,
  ...o,
});

export const CITIES: City[] = [
  {
    id: 'singapore',
    name: 'Singapore',
    theme: 'singapore',
    south: false,
    areas: [
      A('chinatown', 'Chinatown', 'Shophouses, hawker centres and lanterns', 103.8445, 1.283, ['chinatown', 'lanterns'], { bearing: -20 }),
    ],
  },
  {
    id: 'tokyo',
    name: 'Tokyo',
    theme: 'tokyo',
    south: false,
    areas: [
      A('asakusa', 'Asakusa', 'Temple streets, lanterns, the Sumida river', 139.7967, 35.7119, ['temple-town', 'lanterns', 'river'], { bearing: -10 }),
    ],
  },
  {
    id: 'sydney',
    name: 'Sydney',
    theme: 'sydney',
    south: true,
    areas: [
      A('newtown', 'Newtown', 'Cafés, pubs and jacarandas', 151.1795, -33.8975, ['jacaranda', 'nightlife'], { bearing: -30 }),
    ],
  },
  {
    id: 'new-york',
    name: 'New York',
    theme: 'newyork',
    south: false,
    areas: [
      A('west-village', 'West Village', 'Brownstones, cafés and little parks', -74.0037, 40.7343, ['brownstones'], { bearing: 29 }),
    ],
  },
  {
    id: 'shanghai',
    name: 'Shanghai',
    theme: 'shanghai',
    south: false,
    areas: [
      A('french-concession', 'Former French Concession', 'Plane trees, cafés, evening dancing', 121.445, 31.211, ['plane-trees'], { bearing: -15 }),
    ],
  },
];

export function findArea(cityId?: string, areaId?: string): { city: City; area: Area } {
  const city = CITIES.find((c) => c.id === cityId) ?? CITIES[0];
  const area = city.areas.find((a) => a.id === areaId) ?? city.areas[0];
  return { city, area };
}
