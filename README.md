# greengraff

A clean, minimal, self-hostable photo sharing site. Your photos, your server — a calm alternative to Instagram for sharing a curated set of images with friends.

- **Single elegant page** with up to 5 collections (e.g. _Monthly Favourites_, _Film_, _Digital_, _Mobile_).
- **Staggered, justified gallery** (Flickr-style) that adapts to any mix of portrait/landscape photos — no manual layout.
- **Full-screen viewer** with pinch-to-zoom and swipe, powered by PhotoSwipe. Great on mobile.
- **Passphrase gate** — protect the site with a simple shared secret ("what's my middle name?").
- **Automatic monthly refresh** with a live countdown, and optional backups of each period.
- **Folder-driven**: drop photos into a folder, that's it. No database, no admin UI.

> **Heads-up on image protection:** the web cannot truly prevent downloads or screenshots. greengraff adds deterrents (disabled right-click/drag, gated media, no indexing) but these are not guarantees. For real protection, front the site with Cloudflare and consider watermarking.

## Stack

| Layer | Choice |
|---|---|
| Framework | SvelteKit 2 + Svelte 5 + TypeScript |
| Build | Vite 8 |
| Styling | Tailwind CSS 4 |
| Grid layout | `justified-layout` (Flickr) |
| Viewer | PhotoSwipe 5 |
| Image processing | `sharp` (auto-measures dimensions, generates thumb/full derivatives) |
| Scheduling | `node-cron` |
| Deploy | Docker + `@sveltejs/adapter-node` |

## Quick start (Docker)

```bash
git clone <your-fork> greengraff && cd greengraff

# 1. Add your photos (each folder = one collection, folder name = title)
mkdir -p data/collections/"Monthly Favourites" data/collections/Film
cp ~/photos/*.jpg data/collections/Film/

# 2. Configure (optional)
cp .env.example .env
# edit .env — set SITE_PASSPHRASE etc.

# 3. Run
docker compose up -d --build
```

Open `http://localhost:3000`. Put it behind your reverse proxy / Cloudflare with your domain + SSL.

## Local development

Requires **Node 20.19+** (Node 22 recommended).

```bash
npm install
npm run seed     # generates sample images so the site isn't empty
npm run dev      # http://localhost:5173
```

Other scripts: `npm run build`, `npm run preview`, `npm run check`.

## How collections work (folder mode)

- Each **subfolder** of `DATA_DIR` is a collection. The **folder name is the title** — rename the folder to rename the collection.
- **Minimum 1** collection (if empty, a default `Monthly Favourites` folder is created).
- **Maximum** `MAX_COLLECTIONS` (default 5); extras are ignored.
- Up to `MAX_PER_COLLECTION` (default 10) newest images per collection are shown.
- The **first** collection renders as the larger "hero" section (your favourites).
- Supported: `.jpg .jpeg .png .webp .avif .gif .tiff`. Dimensions are read automatically — you never set sizes by hand.

```
data/
  collections/
    Monthly Favourites/   # hero section
      shot-01.jpg
    Film/
    Digital/
    Mobile/
  cache/                  # generated derivatives (safe to delete)
  backups/                # period snapshots (if enabled)
```

## Refresh & backups

`REFRESH_CADENCE` (`weekly` | `biweekly` | `monthly`) drives the on-page countdown and a scheduled job. At each boundary greengraff snapshots the current photos into `BACKUP_DIR` (if `BACKUP_ON_REFRESH=true`) and clears the derivative cache so the new set is picked up. Your source photos are never deleted automatically.

## Immich integration (optional)

Instead of managing folders by hand, greengraff can pull collections from your
[Immich](https://immich.app) server. Set `SOURCE=immich` and provide:

- `IMMICH_URL` — your Immich base URL (e.g. `https://immich.example.com`)
- `IMMICH_API_KEY` — an API key with **`album.read`, `asset.read`, `asset.download`** permissions (Immich → Account Settings → API Keys)
- `IMMICH_ALBUMS` — comma-separated album names, in display order (first = hero). Empty = all albums.

**How it works:** you add photos to those Immich albums throughout the period.
`SYNC_CUTOFF_MINUTES` (default 10) before the refresh boundary, greengraff
downloads the albums into `STAGING_DIR`. At the boundary it swaps staging into
the live set (backing up the previous one), so the drop is instant and the
countdown's reveal shows the new month. Album names map to collection titles;
on a duplicate album name the smallest is used.

**Manual sync (testing):**

```bash
npm run sync              # download albums into STAGING_DIR + print a report
npm run sync -- --promote # also swap into the live site now (simulates a drop)
```

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `ORIGIN` | `http://localhost:3000` | **Required in production.** Your public URL (e.g. `https://photos.example.com`). Needed for the passphrase form to pass CSRF checks. |
| `SITE_PASSPHRASE` | _(empty)_ | Shared secret. Empty = gate disabled. |
| `SITE_PASSPHRASE_QUESTION` | `What's my middle name?` | Prompt shown on the gate. |
| `SOURCE` | `folder` | `folder` or `immich`. |
| `IMMICH_URL` | _(empty)_ | Immich base URL (Immich mode). |
| `IMMICH_API_KEY` | _(empty)_ | Immich API key with album/asset read + download. |
| `IMMICH_ALBUMS` | _(empty)_ | Comma-separated album names, in order. Empty = all. |
| `STAGING_DIR` | `data/staging` | Where next set is downloaded before the swap. |
| `SYNC_CUTOFF_MINUTES` | `10` | Minutes before the boundary to pre-download. |
| `DATA_DIR` | `data/collections` | Where collection folders live. |
| `MAX_COLLECTIONS` | `5` | Max collections shown. |
| `FAVOURITES_FOLDER` | `Monthly Favourites` | Folder shown first as the larger hero section. |
| `MAX_PER_COLLECTION` | `10` | Max images per collection. |
| `MIN_TOTAL_PHOTOS` | `3` | Below this many total photos, the empty state shows. |
| `REFRESH_CADENCE` | `monthly` | `weekly` / `biweekly` / `monthly`. |
| `BACKUP_ON_REFRESH` | `true` | Snapshot before each refresh. |
| `BACKUP_DIR` | `data/backups` | Snapshot location. |
| `CACHE_DIR` | `data/cache` | Derivative cache. |
| `THUMB_MAX_EDGE` | `800` | Grid thumbnail longest edge (px). |
| `FULL_MAX_EDGE` | `2400` | Viewer image longest edge (px). |
| `JPEG_QUALITY` | `82` | Derivative JPEG quality. |

## Security notes

- Put greengraff behind **Cloudflare** (free tier) for bot mitigation, rate limiting, DDoS protection, and to hide your origin IP.
- The passphrase gate sets an HTTP-only cookie so friends answer once. It is a light social gate, not strong authentication.
- The site sends `noindex, nofollow` to stay out of search engines.

## Roadmap

- Immich integration (map albums → collections) as an opt-in source mode.
- Optional watermarking.

## License

MIT — see [LICENSE](./LICENSE).
