# Cozy City

A cozy, toy-town version of real cities to keep open while you work. Little
pastel cars drive the real streets, blob people wander the pavements when you
zoom in, the light follows the real sun, the weather follows the real sky, and
a generated soundscape (rain, city hum, café murmur, lo-fi) plays softly.

Everyone you see is simulated. Nothing is tracked or recorded.

## Run it

Requires Node 22.13 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173 and choose **Enter with sound** or **Enter quietly**.

Production build (a static site: host the `dist/` folder anywhere):

```bash
npm run build
```

Tests:

```bash
npm test
```

## Using it

| Control | What it does |
|---|---|
| Drag, scroll, right-drag | Move, zoom, tilt and turn the map |
| **Places** | Fly to a cozy neighbourhood: Singapore, Tokyo, Kyoto, Paris, London, New York, Amsterdam, San Francisco. Or go anywhere: every street has traffic. |
| **Weather** | Live (from the real sky) or choose clear, rain or snow |
| **Time** | Live (follows the sun over the place you're viewing) or morning, sunset, night |
| **Sound** | Turn sound on or off and mix rain, city, café and lo-fi |
| **Drift** | The camera slowly turns, like a diorama on a turntable |
| **Focus** (or press F) | Hide every control. Move the mouse to get them back; Esc also works. |

Zoom past street level to see people. Below about zoom 12.5 the city is a
quiet overview without traffic.

## How it works

- `src/map.ts`: OpenFreeMap's light style, recoloured into pastels that blend
  day → dusk → night (`src/palette.ts`), with toy-scale 3D buildings in six
  pastel colours.
- `src/sim.ts`: builds a road graph from the real road lines in the loaded map
  tiles, then moves cars and people along it. Cars keep to the correct side of
  the road for the country, queue behind each other, and pick a new turn at
  each junction. People stroll the pavements and footpaths and pause now and
  then. Pure logic, unit-tested.
- `src/world.ts` and `src/render.ts`: keep a calm number of agents for the view
  and draw them on a canvas over the map: chunky cars with headlights at night,
  gummy blob people that bob as they walk, and rain or snow with splashes.
- `src/sky.ts`: the sun's altitude for any place and time.
- `src/weather.ts`: live weather from Open-Meteo, mapped to a mood and intensity.
- `src/audio.ts`: every sound is synthesised with Web Audio (no recordings, no
  licensing). Rain follows the weather; the city and café quieten at night.
  Sound keeps playing when the tab is in the background; drawing pauses.

## Data and licences

- Map: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org),
  data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Weather: [Open-Meteo](https://open-meteo.com). Its free API is for
  non-commercial use. A paid product needs their commercial plan, or another
  weather source behind a small server.

## Known limits and next steps

- Cars and people are drawn on a layer above the map, so when the map is
  tilted a few can appear on rooftops of buildings in front of them. Drawing
  them inside MapLibre's own 3D renderer (a custom WebGL layer) would let
  buildings hide them properly.
- Ideas: streetlights and lit windows at night, birds in parks, boats on
  rivers, busier streets where real data says it's busy, a desktop wallpaper
  version.
