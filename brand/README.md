# Brand

The Sweatshop mascot: a soot-black factory sticker with a burning smoke cloud, furnace windows,
an anger mark and a screaming face, and the stencil `SWEATSHOP` wordmark on a hot-edged plate.

`board.png` is the designer's brand board and the source of everything here. The other files are
cut out of it, so they are only as sharp as the board: about 300px for the mascot and 780px for the
horizontal logo. Replace them with full-size exports when the designer has them.

| File | Use |
| --- | --- |
| `mascot.png` | The app (`src/assets/brand/mascot.png`) at every size, and the favicon |
| `logo-horizontal.png` | The README (`docs/img/logo.png`) and anywhere wide |
| `logo-stacked.png` | Square spaces |
| `wordmark.png` | The wordmark plate alone: the app's top bar (`src/assets/brand/wordmark.png`) |
| `app-icon-1024.png` | The app icon on Windows and Linux |
| `app-icon-macos-1024.png` | The app icon on a Mac: the mascot on a dark rounded tile |
| `mono-*.png` | One-colour versions |
| `github-social-card-1280x640.png` | The public releases repo's social preview, set in its GitHub settings |

Palette: soot #0A0908, panel #110F0D, muted #857B6F, cream #F5EFE6, red #FF6B57, orange #FF9F1C,
yellow #F5C542. Type: the wordmark is custom; the app uses Inter and JetBrains Mono.

`src-tauri/icons/` is made with `pnpm tauri icon brand/app-icon-1024.png`, then `icon.icns` from
`pnpm tauri icon brand/app-icon-macos-1024.png`.
