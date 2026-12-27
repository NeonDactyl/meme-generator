# Meme Generator

A small meme generator that runs entirely in the browser. Images you open, paste or drop are read locally and never uploaded.

## Features

- Starter templates come from `images/`. A file named `distracted-boyfriend.jpg` appears as **Distracted Boyfriend**.
- Two layout presets:
  - **Top / bottom text:** classic uppercase white Impact with a black outline.
  - **Text above:** a white caption band above the image, with plain black sans-serif text.
- Any number of text and image layers. Each one has a bounding box you can move and resize with the mouse, and text shrinks or grows to fit its box.
- Open, paste (Ctrl/⌘+V) or drag and drop an image to use it as the base or as an overlay layer.
- A layer list with drag handles for reordering, plus duplicate and delete buttons. Double-click an empty spot on the canvas to add text there.
- Light and dark themes. The default follows the system setting.
- **Copy meme** copies a full-resolution PNG to the clipboard.

## Adding templates

Put image files (`png`, `jpg`, `jpeg`, `gif`, `webp`, `avif`, `bmp`, `svg`) in `images/`. Name them in kebab-case or snake_case; the build turns the filename into the display name.

## Local development

```sh
python3 build.py                      # writes dist/
python3 -m http.server -d dist 8000   # open http://localhost:8000
```

Clipboard copy needs a secure context. `localhost` and GitHub Pages (https) both count.

## Deploying

`.github/workflows/pages.yml` builds and deploys on every push to `main`. To turn it on, go to **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions**.
