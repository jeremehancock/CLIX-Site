# CLIX-Site

Landing page for [CLIX](https://github.com/jeremehancock/CLIX), a Plex media player for the Linux terminal.

Live at [clix.tvtime.dev](https://clix.tvtime.dev).

A static site with no build step: any static host can serve it.

- `index.html`: the page, including its link preview tags (Open Graph and X).
- `assets/css/styles.css` and `assets/js/main.js`: the same base as the
  [Marquee](https://github.com/jeremehancock/Marquee-Site) and
  [Episodarr](https://github.com/jeremehancock/Episodarr-Site) sites, so they look like one family.
  `main.js` also runs the Copy button next to the install command.
- `assets/css/clix.css`: CLIX's own pieces (the pretend terminal, the install box, the keyboard keys, the
  Plex, CLIX and mpv row).
- `assets/js/terminal.js`: the pretend terminal in the hero. It behaves like the real CLIX menus (arrows,
  Enter, Esc, type to search) with a made-up library, and plays a short demo when it scrolls into view.
- `assets/og-image.png`: the 1200x630 picture shown when the link is shared.

## ❤️ Support this project

[![Buy Me A Coffee](https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png)](https://www.buymeacoffee.com/jeremehancock)

## License

[MIT](LICENSE)

## AI Disclosure

This project was created with the help of AI.
