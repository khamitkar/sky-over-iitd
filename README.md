# Sky Over IITD

A simple live airspace tracker for the **IIT Delhi** campus — see every plane overhead in real time, where flights come from and go to, and when the sky is busiest.

**Live app:** [iitd-sky-rohank.vercel.app](https://iitd-sky-rohank.vercel.app)

![Live Sky view over IIT Delhi](docs/live-sky.png)

## What it shows

- **Live Sky** — Real planes gliding smoothly at 60 FPS over IIT Delhi and Delhi Airport (`DEL`), classified into landing, taking off, or passing over, with one-click live proof on ADS-B Exchange.
- **Routes** — Interactive World and India maps showing the top cities flying into and out of Delhi over `24h`, `7d`, and `30d`.
- **Rhythm** — How low and fast planes pass over campus (compared to Qutub Minar) and a tap-and-slide 24-hour sky traffic chart.
- **Daylight & Night Cockpit** — Clean light and dark themes built for both desktop and mobile.

<p align="center">
  <img src="docs/routes-mobile.png" alt="Mobile Routes view" width="260" />
  &nbsp;&nbsp;&nbsp;
  <img src="docs/rhythm-mobile.png" alt="Mobile Rhythm view" width="260" />
</p>

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. Run tests with `npm test`.

## Stack & data

- **Frontend:** React, TypeScript, Tailwind CSS, Leaflet, D3-Geo
- **Backend:** Vercel Serverless Functions + Upstash Redis (persists real overhead flyovers)
- **Live data ($0):** `opendata.adsb.fi` (aircraft positions) and `api.adsbdb.com` (callsign routes)
