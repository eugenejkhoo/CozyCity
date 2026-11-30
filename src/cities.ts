/**
 * The cities and their neighbourhoods. Each neighbourhood is a small bounded
 * diorama (a circle about 1.3 km across) chosen for its character and for
 * how well it's mapped in OpenStreetMap. You can zoom and tilt inside it, but
 * not wander off.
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
      A('clarke-quay', 'Clarke Quay', 'Bumboats on the river, bars after dark', 103.8465, 1.2899, ['river', 'nightlife'], { bearing: 20 }),
      A('little-india', 'Little India', 'Busy shops, temples, festival lights', 103.852, 1.3066, ['little-india'], { bearing: 10 }),
      A('zoo', 'Singapore Zoo', 'Busy by day, quiet at night', 103.793, 1.4043, ['zoo'], { radius: 800, zoom: 17.6 }),
    ],
  },
  {
    id: 'tokyo',
    name: 'Tokyo',
    theme: 'tokyo',
    south: false,
    areas: [
      A('shibuya', 'Shibuya', 'The crossing, trains and neon', 139.7006, 35.6595, ['bright-lights', 'nightlife'], { bearing: 30 }),
      A('asakusa', 'Asakusa', 'Temple streets, lanterns, the Sumida river', 139.7967, 35.7119, ['temple-town', 'lanterns', 'river'], { bearing: -10 }),
      A('ueno', 'Ueno', 'The park, the zoo and trains', 139.774, 35.713, ['zoo', 'sakura'], { bearing: 15 }),
    ],
  },
  {
    id: 'sydney',
    name: 'Sydney',
    theme: 'sydney',
    south: true,
    areas: [
      A('circular-quay', 'Circular Quay', 'Ferries coming and going', 151.21, -33.859, ['harbour', 'river'], { bearing: -20 }),
      A('bondi', 'Bondi Beach', 'Sand, surf and cafés', 151.2743, -33.8915, ['beach'], { bearing: 120 }),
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
      A('times-square', 'Times Square', 'Bright lights and yellow cabs', -73.9855, 40.758, ['bright-lights', 'nightlife'], { bearing: 29 }),
      A('dumbo', 'DUMBO', 'The bridges, the river and ferries', -73.989, 40.7033, ['river', 'brownstones'], { bearing: -60 }),
    ],
  },
  {
    id: 'shanghai',
    name: 'Shanghai',
    theme: 'shanghai',
    south: false,
    areas: [
      A('the-bund', 'The Bund', 'The Huangpu river and Nanjing Road', 121.486, 31.2388, ['river'], { radius: 700, bearing: 80, zoom: 16.9, pitch: 72 }),
      A('yu-garden', 'Yu Garden', 'Old streets and red lanterns', 121.49, 31.228, ['lanterns', 'chinatown'], { bearing: 0 }),
      A('french-concession', 'Former French Concession', 'Plane trees, cafés, evening dancing', 121.445, 31.211, ['plane-trees'], { bearing: -15 }),
    ],
  },
];

export function findArea(cityId?: string, areaId?: string): { city: City; area: Area } {
  const city = CITIES.find((c) => c.id === cityId) ?? CITIES[0];
  const area = city.areas.find((a) => a.id === areaId) ?? city.areas[0];
  return { city, area };
}
