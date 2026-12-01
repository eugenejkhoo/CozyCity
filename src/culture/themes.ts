/**
 * Each city's character: building colours, what's on its roads and rivers,
 * which little props line its streets, and the sounds it adds. Culture comes
 * from places, food, transport, buildings and festivals; the townsfolk stay
 * the same friendly design everywhere.
 */
import type { ThemeId } from '../cities.ts';

type Triple = [day: string, dusk: string, night: string];

export type PropKind =
  | 'hawker' // round tables and stools by hawker centres
  | 'vending' // glowing vending machines along the pavement
  | 'konbini' // convenience stores glowing day and night
  | 'izakaya' // a red paper lantern by restaurant and bar doors
  | 'watertowers' // wooden water tanks on rooftops
  | 'foodcarts' // food carts with umbrellas at corners
  | 'cafetables' // pavement café tables
  | 'beach'; // umbrellas and towels on the sand in summer

export type BoatStyle = 'bumboat' | 'ferry' | 'yakatabune' | 'cruise' | 'water-taxi';

export type Accent = 'koel' | 'crossing' | 'gulls' | 'horns' | 'bell' | 'ferry-horn' | 'crickets' | 'cicadas' | 'hawker';

export interface Theme {
  id: ThemeId;
  buildings: Triple[];
  cars: string[];
  /** Taxis in their city colour, as a share of cars. */
  taxi?: { colour: string; share: number };
  /** Share of road vehicles that are scooters and e-bikes. */
  scooters: number;
  boat: BoatStyle;
  boatColours: { hull: string[]; roof: string[] };
  train: { body: string; stripe: string };
  /** Share of small streets lined with trees, and the usual kind. */
  streetTrees: number;
  tree: 'round' | 'palm' | 'plane';
  props: PropKind[];
  /** Mornings of tai chi and evenings of square dancing in parks. */
  plazas: boolean;
  accents: Accent[];
  /** The city after dark: sky light and its ground bounce, lit-window colour, ground and road colours. */
  night: { light: string; bounce: string; window: string; land: string; road: string };
}

const PASTEL_CARS = ['#ff9aa2', '#ffb7a1', '#ffd88a', '#b5e8a3', '#9ad7e8', '#a9b8ff', '#d4a5f5', '#ffffff'];

export const THEMES: Record<ThemeId, Theme> = {
  // Shophouse pastels: peach, rose, butter, mint, lilac and sky.
  singapore: {
    id: 'singapore',
    buildings: [
      ['#ffc9b9', '#f4b0a0', '#5a4a78'],
      ['#ffb8cc', '#efa2b6', '#5e4778'],
      ['#ffe2a6', '#f3c78f', '#5a5270'],
      ['#bfe8cf', '#e9c2b4', '#46597a'],
      ['#d8c8f5', '#d0b0d8', '#544a86'],
      ['#bfdcfa', '#d9b7d6', '#4a5b8a'],
    ],
    cars: PASTEL_CARS,
    scooters: 0.04,
    boat: 'bumboat',
    boatColours: { hull: ['#f7c873', '#9ad7e8', '#ff9aa2', '#b5e8a3'], roof: ['#ff8f8f', '#7cc6fe', '#ffd166'] },
    train: { body: '#fff4f4', stripe: '#e8505b' },
    streetTrees: 0.35,
    tree: 'round',
    props: ['hawker', 'cafetables'],
    plazas: false,
    accents: ['koel', 'crickets', 'hawker'],
    night: { light: '#ffd6b8', bounce: '#4a3242', window: '#ffcf7a', land: '#2d2433', road: '#4d3f55' },
  },
  // Soft cream, sakura pink, mint and sky, with the odd pale concrete block.
  tokyo: {
    id: 'tokyo',
    buildings: [
      ['#f7e1d3', '#efc4b2', '#4f4d70'],
      ['#dbe7f6', '#d7c3d4', '#474f74'],
      ['#f8cfdb', '#eeb2c0', '#5a4874'],
      ['#cfead6', '#d8c6b2', '#465a72'],
      ['#f6e4b8', '#ecc79c', '#585070'],
      ['#e7e3ee', '#dccbd6', '#4a5486'],
    ],
    cars: ['#ffffff', '#f2f2f2', '#dfe6ee', '#ffd8a8', '#cfe8ff', '#b5e8a3', '#ffc2d1'],
    taxi: { colour: '#7fb59a', share: 0.12 },
    scooters: 0.06,
    boat: 'yakatabune',
    boatColours: { hull: ['#c9a27a', '#b8916a'], roof: ['#6f5a4a', '#8a6b55'] },
    train: { body: '#c9efd3', stripe: '#2f9e5b' },
    streetTrees: 0.2,
    tree: 'round',
    props: ['vending', 'konbini', 'izakaya'],
    plazas: false,
    accents: ['crossing', 'cicadas', 'crickets'],
    night: { light: '#c9b8ff', bounce: '#2f2a5c', window: '#eef3ff', land: '#201e3a', road: '#3d3968' },
  },
  // Sandstone, white weatherboard, terracotta and sea colours.
  sydney: {
    id: 'sydney',
    buildings: [
      ['#f4dcbc', '#ecc19e', '#5c5070'],
      ['#ffffff', '#f2d8cc', '#50557c'],
      ['#f6c3aa', '#eaa892', '#5e4a72'],
      ['#c8ebe2', '#e0c6b6', '#465c7a'],
      ['#bfe0f7', '#d8b9d4', '#485a88'],
      ['#f9e7a9', '#f0c894', '#5a5470'],
    ],
    cars: PASTEL_CARS,
    scooters: 0.03,
    boat: 'ferry',
    boatColours: { hull: ['#7fc99a'], roof: ['#ffe08a'] },
    train: { body: '#f4ecd2', stripe: '#f2a900' },
    streetTrees: 0.4,
    tree: 'round',
    props: ['cafetables', 'beach'],
    plazas: false,
    accents: ['gulls', 'ferry-horn', 'cicadas'],
    night: { light: '#b9e6ee', bounce: '#24404c', window: '#ffe2a8', land: '#1c2b35', road: '#35505e' },
  },
  // Brownstone, red brick and cream, softened.
  newyork: {
    id: 'newyork',
    buildings: [
      ['#e8b9a8', '#dc9f91', '#5c4470'],
      ['#dcc0a8', '#d1a58f', '#55486c'],
      ['#f3e6cf', '#e8c8b0', '#525273'],
      ['#c9d3e6', '#cdb8cf', '#475280'],
      ['#cfe0cf', '#d6c0aa', '#4a5a74'],
      ['#f6d7a0', '#ebbd8a', '#5a5070'],
    ],
    cars: ['#ffffff', '#dfe6ee', '#c9d3e6', '#ff9aa2', '#b5e8a3', '#a9b8ff', '#e6e1d8'],
    taxi: { colour: '#ffd23f', share: 0.3 },
    scooters: 0.02,
    boat: 'water-taxi',
    boatColours: { hull: ['#ffffff'], roof: ['#7cc6fe', '#ffd23f'] },
    train: { body: '#d3dbe8', stripe: '#5b6bd6' },
    streetTrees: 0.5,
    tree: 'round',
    props: ['watertowers', 'foodcarts', 'cafetables'],
    plazas: false,
    accents: ['horns', 'crickets'],
    night: { light: '#ffdcbc', bounce: '#43303a', window: '#ffd27a', land: '#2a2330', road: '#4b4150' },
  },
  // Shikumen grey brick with red trim, cream and jade.
  shanghai: {
    id: 'shanghai',
    buildings: [
      ['#dedad3', '#d6c3b8', '#4e4c6e'],
      ['#f2b8ae', '#e69f97', '#5c4570'],
      ['#f4e8d4', '#e9cdb4', '#55526e'],
      ['#c4e3d4', '#d4c4b0', '#46596f'],
      ['#e8d0b0', '#dfb595', '#574c6c'],
      ['#cfd8ef', '#cdbad3', '#4a5284'],
    ],
    cars: ['#ffffff', '#f2f2f2', '#dfe6ee', '#9ad7e8', '#ffd8a8', '#b5e8a3', '#d4a5f5'],
    taxi: { colour: '#6fcfc3', share: 0.1 },
    scooters: 0.22,
    boat: 'cruise',
    boatColours: { hull: ['#ffffff', '#f6e7c8'], roof: ['#ff8f8f', '#ffd166'] },
    train: { body: '#dce9f8', stripe: '#d64545' },
    streetTrees: 0.65,
    tree: 'plane',
    props: ['cafetables'],
    plazas: true,
    accents: ['bell', 'ferry-horn', 'cicadas'],
    night: { light: '#ffc9c2', bounce: '#4a2c3a', window: '#ffcf86', land: '#2b1f2c', road: '#4d3a4a' },
  },
};
