# The app's 3D pictures

Our own models, built in code and rendered with Blender 5.2 (Cycles, on the processor). No photographs,
no traced or downloaded models. They fill the 14 slots in `apps/customer-app/constants/pictures.ts`;
the sizes and weight limits are in `docs/ui/kasi-move/new-look/image-prompts.md`, whose prompts were
written for a photograph and are not what these show.

| File | Makes |
|---|---|
| `kit.py`, `kmark.py` | Shared shapes, colours, light and camera; the K route mark |
| `scooter.py`, `cars.py`, `bike.py`, `things.py` | The scooter; the sedan, minivan, bakkie and minibus; the bicycle; the kota, grocery bag, pharmacy pouch, fashion bag and paint tin |
| `pack.cjs` | Trims each render, fits it into its slot and keeps it under its weight (needs the repository's `npm ci`) |
| `render.sh` | All of it, in Git Bash: `BLENDER="/c/path/to/blender.exe" ./render.sh` |

Run `node scripts/check-app-look.mjs` afterwards. It refuses a wrong name or a file over its weight.
