# Cozy City

A little window onto a real neighbourhood to keep you company while you work.
Tiny townsfolk go about their day on the real streets, filling the places
that are busy right now; the light follows the real sun, the weather the real
sky, festivals and seasons the real calendar; and soft generated music and
town sounds follow whatever you're looking at. On its own, the camera drifts
from one person to the next, close up, like watching a model town through a
lens. Tap anyone to follow them yourself, or just let it hum along beside you.

Everyone you see is simulated. Nothing is tracked or recorded.

It installs as an app (look for **Install** in the dock, or your browser's
install button), opens instantly on return visits, and a neighbourhood you've
visited keeps working offline.

**Live: https://eugenejkhoo.github.io/CozyCity/**

## The neighbourhoods

Each one is a bounded diorama about 1.3 km across: you can zoom, tilt and look
around, but not wander off, and the world beyond its edge fades into a soft
tabletop. The view stays close and tilted (you can't zoom out to the whole
neighbourhood at once), and its far and near edges go soft, the way a close-up
photo of a model does.

One neighbourhood per city, each chosen for low-rise streets full of life:

| City | Neighbourhood | Look out for |
|---|---|---|
| Singapore | Chinatown | Rainbow shophouse rows with clay-tile roofs and five-foot ways, a toy Buddha Tooth Relic Temple, lantern lanes, hawker centre tables, the shophouse cats, a koel at dawn |
| Tokyo | Asakusa | Sensō-ji's hall, pagoda and Kaminarimon gate, the lantern lane of Nakamise, the Sumida river, vending machines, glowing konbini, temple cats, cherry blossom in spring, autumn leaves, temple bells on New Year's Eve |
| Sydney | Newtown | Terrace houses, cafés and pubs along King Street, jacarandas in late spring, the bookshop cat, New Year's Eve fireworks at 9 pm and midnight |
| New York | West Village | Brick walk-ups and brownstones, little parks, rooftop water towers, the bodega cat, yellow cabs, bare trees and Christmas lights in winter, snow |
| Shanghai | Former French Concession | Plane-tree avenues turning gold, shikumen lanes, cafés, tai chi at dawn and square dancing after dinner, lots of e-bikes |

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

Visual smoke checks (each city by day or night, following someone, the cats
and dogs, a busker, the focus timer, the drift camera, New Year's fireworks,
snow, and, against a built site, an offline reload), with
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
| Drag, scroll, right-drag | Look around, zoom, tilt and turn. While drifting, the drift camera waits half a minute after you take over, then carries on from where you are. |
| Click or tap someone | Follow them: the camera keeps them in view (swinging round if a building gets in the way) and a caption says what they're up to ("Heading to Maxwell Food Centre", "Having lunch at…"). Stop, Esc or dragging the map lets them go. |
| Click or tap a cat or dog | Meet them: their name, whose they are, and what they're like |
| **Places** | Pick a city and neighbourhood |
| **Weather** | Live (from the real sky) or choose clear, rain or snow |
| **Time** | Live (the local time there), quick picks, or a slider for any time of day; pick a day of the week; **Watch a day** plays 24 hours in a minute; **Notes** on or off (little notes on what's happening: the lunch rush, bars filling up, rain starting, a festival, a busker, fireworks soon) |
| **Install** | Shown when your browser can install it as an app |
| **Sound** | Turn sound on or off and mix rain, city, people, nature and lo-fi |
| **Timer** | A plain focus timer (25, 50 or 90 minutes): a small ring by the clock fills as it runs. When it's done, a soft chime (even if you came in quietly), a warm glow at the edges of the screen, and a note; if it hid the controls, they come back. No streaks, no totals. |
| **Drift** | On unless you turn it off. The camera picks someone out on the street (preferring people out walking, in pairs, with a dog or a balloon, and out in the open where it can see them), follows them close up for a minute or so, then glides over to someone else nearby. With nobody about, the view slowly turns. The caption's **Stop drifting** (or Esc) turns it off. |
| **Focus** (or press F) | Hide every control. Move the mouse to get them back; Esc also works. |

The address bar is always a link to what you're looking at, for example
`#tokyo/asakusa?t=21.5&d=5` (Asakusa at 9:30 pm on a Friday). Add a date to visit
another day of the year: `#sydney/newtown?t=0.05&date=2027-01-01` is
three minutes into the midnight fireworks (a chosen time stays
put, so the show keeps going; leave out `t` to follow the clock on that date).
Seasons and festivals follow the date too. Zoom right in to see the townsfolk's faces.

Try **Newtown** at noon and then on Friday at 23:00, as the crowds move from
the cafés to the pubs. Or **Watch a day** in Shanghai's French Concession for
the tai chi at dawn and dancing after dinner.

### Trying the new look: the window seat

A new look is being tried out behind a switch. Add `?look=model` to the
address (for example `/?look=model#new-york/west-village`) and it's remembered
on this device; `?look=classic` goes back. The usual look stays the default.

- **The Model.** Each neighbourhood becomes an architect's model on a wooden
  table: card buildings in a few close shades per city (brick-printed card in
  West Village, painted shophouse card in Chinatown, pale plaster and dark
  timber in Asakusa), flocked trees, paper roads, and no map labels. A real sun
  (where it actually is for that place and time, kept between 42° and 65° up so
  shadows stay readable) casts soft shadows by day; at night the model is lit
  from inside, cool and dim with warm windows and lamps.
- **Painted figures.** Townsfolk are larger than true scale, as real model
  figures are, with legs that stride and arms that swing, faces, hair, and
  something to carry: a tote, a satchel, a backpack, a phone, a walking stick,
  a helmet on scooters. Each person keeps the same outfit all day.
- **The window seat.** You sit at the window of a café across the street (a
  kopitiam in Chinatown, a kissaten in Asakusa, a terrace café in Newtown,
  exposed brick in West Village, a salon in the French Concession). The
  controls are the things on the sill:

| On the sill | What it does |
|---|---|
| The curtain | Just the town: the curtain draws in and the sill clears (the mug stays). |
| The mug | The focus timer. The coffee goes down as the time passes, and it steams while it runs. |
| The note | Where you are, the time and the weather. Tap it to take another seat (Places). |
| The radio | Sound. The dial lights up while it's on. |
| The menu card | Weather, time of day, drifting and installing. |
| The bell | Rings when the timer is done. |

From the seat you look along the street rather than down onto the roofs: the
camera sits lower and closer, and whoever you're watching is a little below the
middle of the glass with the street ahead of them above. If a roof is in the
way, the camera first turns, then looks a little more steeply down, and only
then moves on to someone else. Rain runs down the glass; snow drifts past it
and frosts the corners.

Captions show low in the window, like film subtitles, just above whatever is
tallest on the sill. Touch the town (drag, turn, tilt or zoom) and you get up:
the room fades and the whole view is yours. Leave it alone for 40 seconds, tap
**Back to my seat**, or press Esc, and you sit back down. On a phone the room
shrinks to a strip of sill and a drape down the side, with the map credit on
the front of the sill.

## Little things to notice

Nothing here needs looking after, and nothing nags: no streaks, countdowns or
push notifications. Focus mode hides every control.

- **Cats and dogs.** Each neighbourhood has its own: a temple cat in Asakusa,
  a shophouse cat in Chinatown, a bodega cat in the West Village, a café dog in
  Newtown. A couple nap on windowsills and doorsteps (different ones each day),
  and now and then another wanders the pavements among the townsfolk for a few
  minutes. Tap one to meet them.
- **Rare little moments.** Keep a neighbourhood open and now and then
  something happens: a busker draws a crowd on a square (with a quiet guitar
  when they're on screen), a couple has wedding photos outside a temple,
  kites go up in the park, a cat sits up on a rooftop. One at a time, minutes
  apart, each for a few minutes; townsfolk walk over to watch, then wander
  off.

## What's in the little world

- **Townsfolk**: original characters (a chubby rounded body, a big round head
  with dot eyes and rosy cheeks, stubby arms and a tiny sprout), softly glowing
  after dark. They walk with a bob, come in pairs (friends, or a parent with a
  child), chat face to face, sit on benches, peek into shop windows, dance
  outside clubs and in plazas, do tai chi, and walk their dogs. Children at
  playgrounds sometimes carry balloons; umbrellas come out in the rain.
- **Realistic crowds**: people walk footpaths and pavements (on the pavement
  side of the street, clear of shopfronts), cross trunk roads only at
  junctions, never walk along motorways, and never through buildings. Each
  place on the map draws people by its typical hours for the local time and
  day of the week: offices fill on weekday mornings, cafés at lunch, bars fill
  after dark and run late on Friday and Saturday, and rain empties parks but
  not shops.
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
  the evening, offices go dark late, museums are dark after
  closing).
- **Zebra crossings** at junctions with main roads.
- **New Year's Eve**, as each city does it: fireworks in Sydney (9 pm and
  midnight), Singapore and New York, temple bells in Tokyo. Crowds gather
  through the evening and face the show; booms arrive a moment after each
  burst.
- **Snow** settles while it snows (live or chosen): roofs, streets, tree tops and
  car roofs whiten, and it slowly melts once it stops.
- **Seasons and festivals by the real date**: cherry blossom, autumn leaves,
  bare winter trees and jacarandas; lanterns for Lunar New Year and the
  Mid-Autumn Festival, Deepavali lights, Christmas trees in lights, Tokyo's
  winter illuminations.
- **Landmarks**: stylised toy versions of each neighbourhood's signature
  buildings, placed on their real footprints, and bridges built from the map.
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
  (`fireworks.ts`), landmarks and bridges (`landmarks.ts`), and each
  neighbourhood's cats and dogs (`strays.ts`).
- `src/life/`: places and typical hours (`places.ts`, `schedule.ts`), walking
  and routing (`path.ts`), the crowd (`crowd.ts`), lit windows (`windows.ts`),
  trains (`trains.ts`), birds, boats, streetlights and parked cars
  (`ambient.ts`), captions for whoever you follow (`captions.ts`), cats and
  dogs napping and wandering (`pets.ts`), rare moments (`moments.ts`), snow
  cover (`snow.ts`), and where fireworks go up and crowds watch (`viewing.ts`).
- `src/main.ts`: the page: panels, time and weather, focus mode and the loop;
  `src/ui/` holds following someone (`follow.ts`, including the glide and
  the line-of-sight check over the roofs), the drift camera choosing who to
  watch (`drift.ts`), the focus timer and its bell (`timer.ts`, `bell.ts`),
  the café window seat (`room.ts`, `room.css`), and the notes.
- `src/look.ts`: which look is shown (`?look=model`), and the model look's
  card, roof and flocking colours for each city.
- `src/notes.ts`: the little notes on what's happening.
- `src/map.ts`: OpenFreeMap's light style recoloured into pastels that blend
  day → dusk → night (and white under snow), and the diorama's soft edge.
- `src/scene/`: a three.js scene drawn inside MapLibre as a custom 3D layer.
  Buildings are extruded from their footprints with facade textures drawn in
  code and windows lit in the shader (`buildings.ts`); toys and landmarks are
  built from simple shapes (`models.ts`, `landmarks.ts`); fireworks are glowing
  points (`fireworks.ts`). The model look's painted figures walk in the vertex
  shader (`people.ts`), and its sun shadows are drawn in a pass of their own,
  because MapLibre narrows the depth range for custom layers. No downloaded
  assets.
- `public/sw.js`: the service worker that makes it open instantly and work
  offline (the page network-first, built files cache-first, map tiles from the
  cache while refreshing in the background; weather is never cached).
- `src/audio.ts`: every sound is synthesised with Web Audio (no recordings, no
  licensing).
- `src/sky.ts`, `src/weather.ts`: the sun, and live weather from Open-Meteo.

## Data and licences

- Map: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org),
  data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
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
- Earlier experiments (more neighbourhoods, adopting strays, a stamp book,
  an adopted resident, postcards, focus sessions that grow the town, and a
  "Watch it grow" history playback for two New York neighbourhoods) are kept
  on the `archive/v6-everything` branch.
- Facades are chosen by kind of building and city, so a building looks like
  its type, not necessarily like the actual building there.
- Fireworks and snow show only when the date (real, or in a link) and the
  weather call for them.
- The soft edges (tilt-shift) are a CSS blur over the map, and they switch off
  on their own on slower devices. In the model look, the sun's shadows are the
  next thing to go on a slow device.
- The model look is being tried out in all five places but was tuned in West
  Village and Chinatown. The window's rooms are drawn in CSS, one style with
  each city's colours, not painted rooms.
- In the model look, the lower window-seat camera sees further down the street,
  so it draws more townsfolk than the old one. The sun's shadows are most of
  its cost (in a software-rendered test browser it runs about as fast as the
  classic look without them).
- Chinatown's shophouse rows are close together, so from the window seat its
  roofs still fill much of the view, and people in the back lanes are often
  half hidden (in the rain, mostly umbrella). Fading the roof between you and
  the person you're watching, like lifting the lid off a model, is the likely
  fix.
- Next: richer street life up close (pairs chatting, benches, queues,
  cyclists, more dog walkers), and longer, less repetitive music.
