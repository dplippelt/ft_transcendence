# Support for additional browsers

**Type**: Accessibility and Internationalization · Minor (1 pt) · **Member(s)**: bewong, jboon, dlippelt, tmitsuya, spyun

---

## Why we chose it

Players use different browsers, and a browser game that only works in one of them shuts out part of its audience. Google Chrome is our default browser. We also support Mozilla Firefox, which uses a different engine (Gecko), and Brave, a privacy-focused browser built on Chromium.

---

## How it was implemented

- **Supported browsers**: Google Chrome (default), Mozilla Firefox and Brave, all on desktop.
- **Browser-independent stack**: the application uses only standard web technologies: React for the interface, Phaser rendering to a canvas for the game, `fetch` and WebSockets for communication, and plain CSS compiled from Sass. None of it relies on features that exist in only one browser.
- **Styles for each engine**: the slider is styled with both the WebKit pseudo-elements (`::-webkit-slider-runnable-track`, `::-webkit-slider-thumb`) and the Firefox ones (`::-moz-range-track`, `::-moz-range-thumb`), so it looks the same in Chromium browsers and Firefox (#3).
- **No dependence on browser defaults**: checkboxes and sliders use `appearance: none` and are drawn with our own CSS, so a browser update cannot change their look (#126). Scrollbars use the standard `scrollbar-width` property (#12, #100), and the in-game menu sets `backdrop-filter` with its `-webkit-` prefix.
- **Standard browser APIs**: keyboard detection uses a media query (`any-pointer: fine` and `any-hover: hover`) instead of user-agent sniffing (#87). Copying 2FA codes uses the Clipboard API, which needs a secure context; the application is served over HTTPS (#95).
- **Testing during development**: team members developed in different browsers from the start: dlippelt in Firefox, and the others in Google Chrome or Brave. Each feature was built in one browser and then used by the rest of the team in theirs, so every part of the application (authentication, profiles, friends, chat, lobbies, all three game modes and the settings) has been in daily use in all three browsers throughout the project, without browser-specific issues.

---

## Browser-specific limitations

- **The local certificate**: every browser needs `caddy-root.crt` to be trusted before it opens the application without a warning (see Instructions in the README). Google Chrome and Brave use the operating system's certificate store, so importing it there once covers both. Firefox can use its own certificate store instead: if it still shows a warning after the certificate was trusted in the operating system, also import it in Firefox under Settings → Privacy & Security → Certificates → View Certificates → Authorities.

---

## Challenges

- **Different engines, one look.** Chromium and Firefox style form controls with different pseudo-elements, and their default styles differ. Styling each control for both engines, and drawing controls ourselves where needed, keeps the interface the same everywhere.
- **Browser updates.** A browser update changed the look of the default checkbox. Drawing it with our own CSS removed that dependency (#126).
- **Detecting capabilities instead of browsers.** Checking for a keyboard through media queries works the same in every browser, while user-agent strings are unreliable and Brave reports itself as Chrome.
- **Signing in with Google in every browser.** Google's sign-in library behaves differently per browser: Chrome uses FedCM, its built-in sign-in prompt; Firefox does not support FedCM and falls back to popups and iframes, which its stricter cookie protection can break; and Brave blocks Google sign-in buttons on other sites by default. We replaced the library with a server-side redirect flow: the whole tab goes to Google and back, which every browser handles the same way (#93).


**Contributions**

- All members: development and day-to-day testing in Firefox, Google Chrome and Brave.
- dlippelt: Cross-browser styling and keyboard detection (#3, #12, #87, #100, #126).
- bewong: Google sign-in through a server-side redirect instead of popups and FedCM (#93).
