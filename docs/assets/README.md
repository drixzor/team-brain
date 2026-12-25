---
title: "README images: how they are made"
type: doc
project: internal
date: 2026-12-25
status: active
tags: [assets, readme, screenshots]
---

# README images: how they are made

Everything in this folder is generated, so it can be refreshed whenever the CLI output changes.

| File | What it is |
|---|---|
| `banner.webp`, `logo.svg` | Project banner (hand-made artwork, not generated) and mark |
| `works-with-ai.png`, `works-with-storage.png` | "Works with" strips built from `logos/` |
| `screenshots/*.png` | Terminal screenshots rendered from **real `tb` output** |
| `src/` | The generators (below) and the captured text the screenshots are drawn from |

The screenshots are not mock-ups: `src/capture.sh` runs the actual commands in a throwaway copy
of the workspace and saves their output (`src/shots/`). The storage screenshots use the test
suite's fake `rclone`, which maps a remote to a local folder, so no cloud account was involved;
the `tb` output you see is exactly what you get against a real remote.

## Regenerate

```bash
bash docs/assets/src/capture.sh          # real tb output → src/shots/
node docs/assets/src/render.mjs          # → PNGs   (needs Playwright, dev-only)
python3 docs/assets/src/optimize.py      # shrink ~10x (needs Pillow, dev-only)
```

Playwright and Pillow are deliberately **not** dependencies of the project; install them only
when you regenerate images. See `logos/README.md` for logo sources and the trademark notice.
