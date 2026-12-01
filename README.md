# Cozy City

Little dioramas of real neighbourhoods to keep open while you work. Pastel
cars drive the real streets, chubby townsfolk fill the places that are busy
right now, festivals and seasons follow the real calendar, the light follows
the real sun, the weather follows the real sky, and a generated soundscape
follows whatever you're looking at.

Everyone you see is simulated. Nothing is tracked or recorded.

It installs as an app (look for **Install** in the dock, or your browser's
install button), opens instantly on return visits, and a neighbourhood you've
visited keeps working offline.

**Live: https://eugenejkhoo.github.io/CozyCity/**

## The neighbourhoods

Each one is a bounded diorama about 1.3 km across: you can zoom, tilt and look
around, but not wander off, and the world beyond its edge fades into a soft
tabletop.

| City | Neighbourhoods | Look out for |
|---|---|---|
| Singapore | Chinatown, Clarke Quay, Little India, Singapore Zoo | Rainbow shophouse rows with clay-tile roofs and five-foot ways, a toy Buddha Tooth Relic Temple, lantern lanes, hawker centre tables, the Sri Veeramakaliamman temple tower, bumboats with painted eyes, Deepavali lights, elephants and giraffes at the zoo, a koel at dawn |
| Tokyo | Shibuya, Asakusa, Ueno | Sensō-ji's hall, pagoda and Kaminarimon gate, Bentendo on Shinobazu pond, the scramble crossing, the lantern lane of Nakamise, neon and screens in Shibuya, vending machines, glowing konbini, trains on the real lines, pandas, cherry blossom in spring, autumn leaves, winter illuminations |
| Sydney | Circular Quay, Bondi Beach, Newtown | Sandstone around the quay, the harbour bridge's arch, Bondi Icebergs' ocean pool, New Year's Eve fireworks at 9 pm and midnight, green-and-yellow ferries, beach umbrellas and towels in summer, palms, jacarandas in late spring, gulls |
| New York | West Village, Times Square, DUMBO | Brick walk-ups, Times Square's signs, screens and red steps (and confetti at midnight on New Year's Eve), Jane's Carousel, the bridges over the East River, rooftop water towers, yellow cabs, food carts, bare trees and Christmas lights in winter |
| Shanghai | The Bund, Yu Garden, Former French Concession | The Pudong skyline across the Huangpu, the Huxinting teahouse and its zigzag bridge, shikumen lanes, cruise boats, red lanterns, plane-tree avenues turning gold, tai chi at dawn and square dancing after dinner, lots of e-bikes |

Culture comes from places, food, transport, buildings and festivals; the
townsfolk are the same friendly design everywhere.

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

Visual smoke checks (each city by day and night, following someone, New
Year's fireworks, snow, and, against a built site, an offline reload), with
screenshots in `e2e/out/`. Start `npm run dev` first, or pass a built site's
address:

```bash
npm run e2e
```

## Publish it (GitHub Pages)

`.github/workflows/pages.yml` tests, builds, runs the visual smoke checks
against the built site, and publishes it on every push to `main` (the
screenshots are kept with each run). The site appears at `https://<user>.github.io/<repo>/` (the
workflow sets the base path from the repository's name).

## Using it

| Control | What it does |
|---|---|
| Drag, scroll, right-drag | Look around, zoom, tilt and turn |
| Click or tap someone | Follow them: the camera keeps them in view and a caption says what they're up to ("Heading to Maxwell Food Centre", "Having lunch at…"). Stop, Esc or dragging the map lets them go. |
| **Places** | Pick a city and neighbourhood |
| **Weather** | Live (from the real sky) or choose clear, rain or snow |
| **Time** | Live (the local time there), quick picks, or a slider for any time of day; pick a day of the week; **Watch a day** plays 24 hours in a minute; **Notes** on or off (little notes on what's happening: the lunch rush, the zoo closing, bars filling up, rain starting, a festival, fireworks soon) |
| **Install** | Shown when your browser can install it as an app |
| **Sound** | Turn sound on or off and mix rain, city, people, nature and lo-fi |
| **Drift** | The camera slowly turns, like a diorama on a turntable |
| **Focus** (or press F) | Hide every control. Move the mouse to get them back; Esc also works. |

The address bar is always a link to what you're looking at, for example
`#tokyo/ueno?t=21.5&d=5` (Ueno at 9:30 pm on a Friday). Add a date to visit
another day of the year: `#sydney/circular-quay?t=0.05&date=2027-01-01` is
three minutes into the midnight fireworks over the harbour (a chosen time stays
put, so the show keeps going; leave out `t` to follow the clock on that date).
Seasons and festivals follow the date too. Zoom right in to see the townsfolk's faces.

Try **Singapore Zoo** at 11:00 and then at 23:00, or **Clarke Quay** at noon
and then on Friday at 23:00: the zoo empties at closing time and the crowds move
to the bars along the river. Or **Watch a day** in Shanghai's French
Concession for the tai chi at dawn and dancing after dinner.

## Watch it grow (prototype)

In **DUMBO** and the **West Village**, the hourglass on the place card plays
the neighbourhood from 1800 to today, a year every second (about four
minutes):
- buildings rise in the year they went up;
- horses and carriages give way to early cars, then today's traffic;
- dirt lanes are paved around the turn of the century;
- the Brooklyn Bridge (1883), the Manhattan Bridge (1909) and Jane's Carousel
  (2011) appear in their years, with a few real moments captioned on the way.

Pause it, scrub through the years, or jump to **Today**, where the live town
carries on. A link can start it at a year: `#new-york/dumbo?history=1850`.

Building years come from New York City's own building records (NYC Open Data,
Building Footprints) where they match a building on the map; the rest are
estimated from the records around them, and the bar says how many were
matched. Older years in the city's records are often approximate.
They're in `public/history/` (about 75% of DUMBO's buildings and 92% of
the West Village's matched). To refresh them, run **Actions → Fetch history
data** on GitHub (`scripts/history/nyc.mjs`) and commit the result.

`scripts/clip.mjs` renders a short video of a playback (needs ffmpeg).

## The journal: strays, your shelter, and more

Everything here is optional (**Journal → Settings** switches any of it off,
or all of it at once), and nothing nags: no streaks, countdowns or push
notifications. Focus mode hides it all.

- **Adopt a stray.** Now and then (rarely) a stray cat or dog wanders among
  the townsfolk. Strays belong to places: a temple cat in Asakusa, a shop cat
  in Chinatown, a beach dog at Bondi, a bodega cat in New York. Each has a
  name, a colour pattern and a small trait. Tap one to adopt it (you can
  rename it first). Missed one? It comes back another day.
- **Your shelter** (**Journal → Shelter**) shows everyone you've adopted.
  Your pets then turn up around the neighbourhoods, cats napping on
  windowsills and dogs on doorsteps; switch any of them to "staying in".
- **Adopt a resident.** While following someone, choose **Adopt**: they
  get a name, a home and a daily routine made from real places nearby
  (breakfast, work or school, lunch, a walk, dinner, home; a different day at
  the weekend). Whenever you visit their neighbourhood they're out on their
  routine, with a little heart above them, going inside at work and home at
  night; one of your pets can walk with them. **Journal → Resident** shows
  where they are now, their week, and a diary of what they got up to while you
  were away.
- **Focus sessions that grow the town** (**Journal → Grow**): start a 15, 25
  or 50 minute session (it can hide everything else while it runs). A small
  ring by the clock fills as it goes, with no ticking numbers. When it's done,
  a soft chime, a little sparkle, and something new in the neighbourhood
  you're in: a planter of flowers, a young tree, a café table, a tree in
  fairy lights. They're there every time you come back. Stopping early is
  fine; nothing is lost and nothing is said.
- **Postcards.** The camera on the place card (or **P**) frames the view
  as a postcard: the neighbourhood's stamp, a postmark, and a caption of the
  place and moment ("Chinatown, Singapore · 6:36 pm, Saturday · Clear, 27°",
  plus any festival or rare moment in view). Save it, or share it where your
  device can.
- **Rare little moments.** Keep a neighbourhood open and now and then
  something happens: a busker draws a crowd on a square (with a quiet guitar
  when they're on screen), a couple has wedding photos outside a temple,
  kites go up in the park, a cat sits up on a rooftop. One at a time, minutes
  apart, each for a few minutes; townsfolk walk over to watch, then wander
  off.
- **Stamp book** (**Journal → Stamps**): a stamp for each neighbourhood you
  visit, each landmark you spot up close, each festival and season you see
  (on its real date, or a date chosen in a link), and each rare moment you
  catch.
- **Cozy City Plus** (cosmetic only): a bigger shelter, collars, rarer
  patterns among the strays, and shelter decorations. There are no payments
  yet; a link with `?plus` switches the extras on in your browser to try them
  (`?plus=0` off).
- What you collect is kept in this browser only; syncing across devices
  would need accounts.

## What's in the little world

- **Townsfolk**: original characters (a chubby rounded body, a big round head
  with dot eyes and rosy cheeks, stubby arms and a tiny sprout), softly glowing
  after dark. They walk with a bob, come in pairs (friends, or a parent with a
  child), chat face to face, sit on benches, peek into shop windows, dance
  outside clubs and in plazas, do tai chi, and walk their dogs. Children at the
  zoo and playgrounds sometimes carry balloons; umbrellas come out in the rain.
- **Realistic crowds**: people walk footpaths and pavements (on the pavement
  side of the street, clear of shopfronts), cross trunk roads only at
  junctions, never walk along motorways, and never through buildings. Each
  place on the map draws people by its typical hours for the local time and
  day of the week: offices fill on weekday mornings, the zoo is busy by day and
  shut at night, bars fill after dark and run late on Friday and Saturday,
  beaches fill on summer afternoons, and rain empties parks but not malls.
- **Traffic** follows a daily rhythm, with more of it near busy places, each
  city's taxis and (in Shanghai especially) e-bikes. Car parks fill when places
  nearby are busy. Trains run on the real surface railways.
- **Buildings like a miniature model of the real place**: each footprint from
  the map, with a facade that suits it: glass towers, New York brick walk-ups,
  Singapore shophouses with clay roofs and shuttered windows, Tokyo's tiled
  concrete with balconies, Shanghai's grey-brick shikumen, Sydney sandstone, and
  plain rendered blocks. Real colours come from the map where it knows them.
  Buildings with shops get shopfronts and striped awnings at street level, and
  roofs have air-conditioning units, little gardens and (in New York) water
  towers.
- **Night**: each city has its own night light (warm amber in Singapore, violet
  in Tokyo, teal in Sydney…), streetlights with pools of warm light, and
  windows that light one by one, following what each building is (homes glow in
  the evening, offices go dark late, the zoo and museums are dark after
  closing).
- **Zebra crossings** at junctions with main roads, and the Shibuya scramble's
  diagonals.
- **New Year's Eve**, as each city does it: fireworks over Sydney Harbour (9 pm
  and midnight) and over the water in Singapore and New York, confetti in Times
  Square, temple bells in Tokyo, the Customs House clock in Shanghai. Crowds
  gather by the water through the evening and face the show; booms arrive a
  moment after each burst.
- **Snow** settles while it snows (live or chosen): roofs, streets, tree tops and
  car roofs whiten, and it slowly melts once it stops.
- **Seasons and festivals by the real date**: cherry blossom, autumn leaves,
  bare winter trees and jacarandas; lanterns for Lunar New Year and the
  Mid-Autumn Festival, Deepavali lights, Christmas trees in lights, Tokyo's
  winter illuminations.
- **Landmarks**: stylised toy versions of each neighbourhood's signature
  buildings, placed on their real footprints; bridges built from the map (towers
  and cables, or an arch in Sydney); a distant skyline from the Bund; toy
  animals at the zoos; neon signs and changing screens in Shibuya and Times
  Square.
- **Birds** peck in parks and fly off in flocks; **boats** cross rivers and
  harbours in each city's style.
- **Sound** follows what's on screen: traffic, a murmur where people are, wok
  clatter by hawker centres, muffled music near the bars at night, birds and
  rustling leaves in parks, crickets and cicadas in season, water by the river,
  waves at the beach, and a few accents per city.

## How it works

- `src/cities.ts`: the cities and their neighbourhoods.
- `src/area/`: fetches a neighbourhood's vector tiles once (`tiles.ts`, clipped
  so tiles join exactly) and turns them into roads, rail, places, buildings,
  parks, water and sand (`data.ts`).
- `src/world.ts`: builds the neighbourhood once and runs it every frame; only
  what's on screen is drawn, and nothing is rebuilt while you look around.
- `src/culture/`: each city's theme (`themes.ts`), seasons and festival dates
  (`calendar.ts`), building facades (`facades.ts`), props placed from the real
  map (`props.ts`), zebra crossings (`crossings.ts`), New Year's Eve
  (`fireworks.ts`), and landmarks, bridges and zoo animals (`landmarks.ts`).
- `src/life/`: places and typical hours (`places.ts`, `schedule.ts`), walking
  and routing (`path.ts`), the crowd (`crowd.ts`), lit windows (`windows.ts`),
  trains (`trains.ts`), birds, boats, streetlights and parked cars
  (`ambient.ts`), captions for whoever you follow (`captions.ts`), snow cover
  (`snow.ts`), and where fireworks go up and crowds watch (`viewing.ts`).
- `src/notes.ts`: the little notes on what's happening.
- `src/map.ts`: OpenFreeMap's light style recoloured into pastels that blend
  day → dusk → night (and white under snow), and the diorama's soft edge.
- `src/scene/`: a three.js scene drawn inside MapLibre as a custom 3D layer.
  Buildings are extruded from their footprints with facade textures drawn in
  code and windows lit in the shader (`buildings.ts`); toys and landmarks are
  built from simple shapes (`models.ts`, `landmarks.ts`); fireworks are glowing
  points (`fireworks.ts`). No downloaded assets.
- `public/sw.js`: the service worker that makes it open instantly and work
  offline (the page network-first, built files cache-first, map tiles from the
  cache while refreshing in the background; weather is never cached).
- `src/audio.ts`: every sound is synthesised with Web Audio (no recordings, no
  licensing).
- `src/sky.ts`, `src/weather.ts`: the sun, and live weather from Open-Meteo.

## Data and licences

- Map: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org),
  data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Building years (Watch it grow): [NYC Open Data](https://opendata.cityofnewyork.us)
  Building Footprints, under the NYC Open Data Terms of Use.
- Weather: [Open-Meteo](https://open-meteo.com). Its free API is for
  non-commercial use. A paid product needs their commercial plan, or another
  weather source behind a small server.
- 3D: [three.js](https://threejs.org) (MIT).

## Known limits and next steps

- Opening hours are typical hours by kind of place, not each venue's real hours.
- Shanghai's map data is thinner than the other cities', so its neighbourhoods
  have fewer places (and so fewer people at them).
- Festival dates are listed for 2026–2028; Deepavali after 2027 is added when
  Singapore announces it.
- Figures are drawn larger than life so they can be seen, so in very narrow
  lanes they can brush against walls.
- Landmarks are simple stylised toys, not models of the real buildings. Some
  landmarks' images are protected for commercial use (the Sydney Opera House
  is deliberately left out); check before selling merchandise or ads that
  feature them.
- Watch it grow is a prototype for two New York neighbourhoods. Streets,
  coastlines and the bridges' roads are today's throughout; only the buildings,
  traffic, paving, landmarks and street things change with the years.
- Facades are chosen by kind of building and city, so a building looks like
  its type, not necessarily like the actual building there.
- Fireworks and snow show only when the date (real, or in a link) and the
  weather call for them.
- Ideas: a desktop wallpaper version, more cities, Lunar New Year and other
  festival shows, real-time transit where open data exists.
