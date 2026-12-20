# Remote players (online co-op)

**Type**: Gaming and user experience · Major (2 pts) · **Member(s)**: tmitsuya, jboon

---

## Why we chose it

We wanted players to be able to play Math Crawler together across distance. Online co-op lets two friends play together from separate computers, starting from a lobby.

---

## How it was implemented

Online co-op uses an authoritative server:

- The game server manages sessions and runs the simulation (#47).
- The server generates the map with the same seeded generator as the client (#69), simulates player movement with continuous collision detection (#105), spawns enemies (#106) and runs combat (#78).
- Combat on the server: a Python port of the combat system (deck, hand, target numbers, equation evaluation, turns and damage). It runs inside the game loop and records every change as an ordered event in the snapshot (#78). The host's operator setting is passed from the lobby to the server's combat (#109).
- Fixed-tick game loop: the server runs 20 ticks per second from accumulated real time, at most 5 ticks per iteration. Each tick applies at most one queued action per player (#78, #113).
- Client sync: the game socket and session hooks (#71). The client sends one action per tick and switches between the dungeon and combat scenes based on the snapshots (#82, #89). Players and enemies move with linear interpolation (#84). Combat events are played back in order by sequence number, with a full resync when events are missed (#89, #96). The online combat buttons are disabled when the player cannot act (#110).
- Reconnection: game sockets are authenticated with single-use tickets (#97). Close codes decide whether to reconnect, a watchdog stops sending after 500 ms and reconnects after 3 s without a snapshot, with up to 5 attempts, and an overlay offers a way back to the lobby (#102). Sequence numbers and action queues are reset on reconnect, and animations are not replayed (#96).
- Slow connections: smaller snapshots that carry only the player's own combat, a sender task per connection that always sends the latest snapshot, and skipping a backlog of idle inputs (#113).
- Lobby and game session: Resume and Leave buttons, handing the host role to the guest, and no joining or inviting while a game is running. A player who resumed alone no longer gets a frozen game (#99).
- End of the game: the server decides the result. The team wins after the last level and loses when every player is defeated, and both players see the same result. The final state is sent for 5 s before the session closes (#121). Only players who are still alive move to the next level, with HP and MP restored (#123).

---

## Challenges

- **One source of truth.** The server runs the game at a fixed tick rate and sends snapshots, so both players see the same state and clients cannot change the outcome.
- **A loop that keeps time.** Sleeping one tick minus the work time made the server tick slightly slower than the clients sent actions, so the action queues kept growing. The loop now accumulates real elapsed time and runs as many fixed ticks as it needs, capped at 5 per iteration (#113).
- **Identical maps.** Client and server use the same Mersenne Twister generator, so the same seed produces the same dungeon.
- **Lag and disconnects.** Interpolated movement hides network jitter, and reconnection with sequence numbers restores the game without losing or replaying actions.
- **Lobby and game session in sync.** Players leave or resume a running game from the lobby, the host role passes to the guest when the host leaves, and nobody can join or be invited while a game is running. A player who resumed alone used to get a frozen game; now only the first start waits for both players (#99).
- **One game, two languages.** Single player runs in the browser in TypeScript, while online co-op runs on the server in Python. The deck, target numbers, equation evaluation, turns and damage were ported to Python with the same rules, and the dungeon uses the same Mersenne Twister generator, so both modes play the same (#69, #78).
- **Rendering from fixed-rate snapshots.** The server sends 20 snapshots per second, while the browser draws at the screen's frame rate. Characters are interpolated towards their latest position, combat events carry sequence numbers and are played one after another, and the client jumps to the full state when it misses events, falls too far behind or the tab is hidden (#82, #84, #89).

**Contributions**

- tmitsuya: Server-side combat and the fixed-tick game loop, client synchronization, reconnection, slow-connection handling, lobby and game-session handling, and the end of the game (#71, #78, #82, #84, #89, #96, #97, #99, #102, #109, #110, #113, #121, #123).
- jboon: Game sessions, connection management, map generation, physics and enemy spawning (#47, #69, #105, #106).
