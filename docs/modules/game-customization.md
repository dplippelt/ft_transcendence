# Game customization options

**Type**: Gaming and user experience · Minor (1 pt) · **Member(s)**: dlippelt, tmitsuya

---

## Why we chose it

Choosing the operators lets players adjust the difficulty to their level of arithmetic, which fits the game's learning goal.

---

## How it was implemented

- Players choose which operators appear in combat, in a popup before each game or on the Settings page. At least one operator must be selected; addition and subtraction are the default.
- The selection is saved per user in local storage and passed to single-player and local co-op games as a bitmask in the game URL, so it survives a page refresh. Guests always play with the default operators (#61, #64, #85).
- The combat system only deals and evaluates the selected operators (#65).
- In online co-op, the host's selection is sent when the game is started from the lobby (POST /lobbies/{id}/start with ops_mask), and the game server deals and evaluates only those operators (#109).

---

## Challenges

- **Settings that survive a refresh.** Storing the selection in the URL keeps it after a reload and makes it part of the game's route.
- **Solvable targets for any selection.** Target numbers must stay reachable with only the selected operators in the hand.
- **One setting for both players.** In online co-op both players must play with the same operators, so the host's setting is used for the whole session.

**Contributions**

- dlippelt: Selection popup, settings, operator context and URL handling (#61, #64, #85).
- tmitsuya: Selected operators in combat and the host's setting in online co-op (#65, #109).
