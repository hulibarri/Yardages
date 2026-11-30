# Green Reads (Pinehurst)

Putting-green slope maps for Pinehurst Resort (No. 1–8, No. 10, The Cradle, Thistle Dhu and the practice greens), made for iPhone and usable offline.

Part of Rat Lab Golf: the **Green Reads** button on the home screen opens `greens/`.

## Data
- **Elevation:** 2015 NCFMP Lidar, Statewide North Carolina (Phase 3), bare-earth ground points, from NOAA's public bucket (dataset 6209). Each green is a 0.5 m surface fitted with a weighted local plane (σ 1.2 m). About 1.9 ground points per m² on greens, with about 2 cm of fit noise.
- **Green outlines and hole numbers:** © OpenStreetMap contributors (ODbL). Outlines are hand-traced and can be off by a few meters, so the terrain is shown with a margin around each one.
- USGS 3DEP only has 2003 ~3 m data for Pinehurst, which isn't detailed enough for greens, so this site uses the NOAA-hosted state LiDAR.

## Known gaps
- No. 9: no greens in OpenStreetMap.
- No. 7: only 9 greens mapped (7 numbered). No. 5 is missing holes 4 and 18, No. 4 is missing hole 12, and No. 8 is missing hole 14. No. 10 has only 4 numbered holes.
- No. 4 (2018 rebuild), The Cradle (2017), Thistle Dhu (2018) and No. 10 (2024) were built after the 2015 survey, so their slopes are hidden by default.

All data is stored in `data/`. The site makes no live downloads.
