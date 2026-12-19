# Cooperative Dungeon Crawler (custom module)

**Type**: Modules of choice · Major (2 pts) · **Member(s)**: jboon, tmitsuya, dlippelt

---

## Why we chose it

Math Crawler was designed from the start as a cooperative game. Players explore a procedurally generated dungeon and fight its monsters by building arithmetic equations from cards, either alone or together with a friend. The game is aimed at players aged 13 and up who enjoy dungeon crawlers and want to practice arithmetic, and playing together fits that audience better than beating each other.

The subject's Gaming and user experience category lists the Major module "Implement a complete web-based game where users can play against each other". Our game meets the technical requirements of that module, but its players do not play against each other: they play together against the game. Rather than stretch the wording of the listed module, we claim the game as a custom Major module. It covers the same requirements and adds systems that a head-to-head game does not need: procedural level generation, computer-controlled enemies and cooperative rules for a shared world.

### Comparison with the listed game module

| Requirement of the listed module | Math Crawler |
|---|---|
| A complete web-based game | The whole game runs in the browser: landing page, operator selection, dungeon, combat, game over and victory screens, and an in-game manual. |
| Users can play against each other | Users play **with** each other against the game. This is the only difference from the listed module. |
| The game can be real-time multiplayer | Two players play the same game at the same time: on one computer in local co-op, or on separate computers in online co-op (claimed separately as the Remote players module). |
| Players must be able to play live matches | Co-op sessions are played live by both players together. Exploration is real time, and combat is turn based with a 30-second timer. |
| The game must have clear rules | The rules are explained in the How to Play manual inside the application: game modes, operator selection, controls, exploration, combat, equation building, turns, and winning and losing. |
| The game must have win/loss conditions | **Win**: defeat every enemy on a level to unlock the exit, reach the exit to finish the level, and clear all levels to win. **Loss**: a player whose HP reaches 0 is defeated. In single player that means game over; in co-op the other player can carry on, and the defeated player is revived at the start of the next level if their partner reaches the exit. |
| The game can be 2D or 3D | 2D, built with Phaser 4. |

### Value it adds to the project

- **It is the center of the application.** The social features lead to it: players add friends, chat, create a lobby, invite a friend and start a co-op run together.
- **It is the game that other modules build on.** The Remote players module (online co-op) and the Game customization module (operator selection) both extend this game. The subject requires a game to be implemented before those modules can be claimed, and this module provides it.
- **It gives the project a purpose of its own.** Combining dungeon exploration with arithmetic gives players a reason to practice mental math, which a generic game would not.

### Why it deserves Major status

- **Scope.** The game consists of several subsystems: procedural dungeon generation, enemy AI, a card combat engine, cooperative rules, a React interface layered on the game canvas, and an in-game manual. Each would be a substantial feature on its own.
- **Size.** About 6,300 lines of client-side game code: about 4,700 lines of Phaser scenes and game objects in 57 files, plus the game UI, the game page and the manual. This count leaves out the roughly 1,300 lines of online co-op client code and the server-side game, which belong to the Remote players module.
- **Effort.** Three team members worked on it for six months (June to December 2026), across about 20 pull requests for the core game. Apart from the initial Phaser setup, each of them was reviewed by at least one other member, usually two.
- **Comparison.** The listed game module is a Major module worth 2 points. Our game meets each of its requirements apart from playing against each other, and goes beyond it with procedural generation, computer-controlled enemies and cooperative rules. Claiming it as a Major module therefore matches the subject's own valuation of a complete game.

---

## How it was implemented

The game is written in TypeScript with Phaser 4 and runs inside the React application. Phaser renders the game world (dungeon, characters, cards) on a transparent canvas, and React renders everything around and on top of it (backgrounds, HUD, combat controls, menus), so the in-game interface uses the same design system as the rest of the application.

### Dungeon exploration (jboon)

- **Procedural generation**: each level is generated from a seed. Rooms and hallways are placed and connected with doorways, and floor and wall tiles are chosen with a weighted randomizer through typed tile mappings (#14). The generator guarantees the requested minimum number of rooms and keeps doorways from blocking hallways (#69).
- **Shared seeded randomness**: the frontend uses the Mersenne Twister generator, the same algorithm as Python's `random` module, so the client and the game server produce identical layouts from the same seed (#69).
- **Enemy AI**: enemies are component-based game objects. Their behavior is a finite-state machine with stateless states (idle, wander, chase, recall, combat, die), driven by a sight sensor with a sight and a search radius and a location component that tracks which room each character is in. Enemies wander until they spot a player, chase them, and return to their position when they lose the player or survive a fight (#20).
- **Scene flow**: a game manager scene switches between the dungeon and combat, spawns players and enemies in rooms, unlocks the exit door when every enemy on the level is defeated, and moves the players to the next level (#30).

### Combat (tmitsuya)

- **Cards**: number and operator cards, a deck generated by softmax-weighted sampling in which every generated card lowers the weight of its value, so the deck stays varied, a hand of 8 cards that always contains at least one operator and two numbers, and card slots for building an equation (#5, #9, #19).
- **Evaluation**: the selected cards are validated and evaluated as an equation, including division and modulo (#15).
- **Target numbers**: for every round, up to three target numbers are generated that the current hand can actually reach, using 1, 2 or 3 operators. Generation retries a limited number of times and falls back to a valid formula, and it avoids division by zero (#58).
- **Turns and damage**: a turn manager runs the 30-second player turn and the enemy turn (#23). Hitting a target deals 2, 4 or 8 damage depending on the number of operators, and a successful hit protects the player from the next enemy attack (#44).
- **Presentation**: a layout manager keeps sprites, cards and slots aligned at any window size, and an animation system plays dealing, selection, attack and damage animations (#44).

### Cooperative mechanics, game UI and React↔Phaser bridge (dlippelt)

- **Local co-op** (#67): a second player with its own controls and sprite, and a shared camera that follows the midpoint between both players, with a tether that stops them from moving more than a screen apart. When one player dies or reaches the exit, the tether is released so the other can move freely, and a dead player is removed so enemies stop chasing them. A level is finished once every surviving player has reached the exit, and a fallen player is revived at the start of the next level.
- **Game UI** (#26, #42, #53, #57, #63, #75): HP and MP bars, the attack and redraw buttons, the turn timer, the target number display, the level indicator, the in-game menu, the game over screen and the How to Play manual, all as React components.
- **React↔Phaser bridge** (#26, #53): React components request game state through request/response events on a shared event bus, and each Phaser scene registers its matching listeners in one place. The Phaser instance survives navigation to the friends, profile, manual and legal pages, so players can open them without losing their game. The turn timer pauses when the menu opens and when the browser tab is hidden or loses focus.

### Key folders

| Folder | Contents |
|---|---|
| `services/frontend/app/src/game/scenes` | Game manager, dungeon and combat scenes |
| `services/frontend/app/src/game/gameobjects` | Players, enemies, dungeon, cards and combat managers |
| `services/frontend/app/src/game/map` | Procedural dungeon generation |
| `services/frontend/app/src/game/components` | Components shared by game objects (movement, keyboard input, sight sensor, location, finite-state machine and enemy states) |
| `services/frontend/app/src/components/Game` | React game UI (HUD, combat buttons, timer, target numbers, game over) |
| `services/frontend/app/src/pages/PhaserGame` | The game page and the React↔Phaser lifecycle |
| `services/frontend/app/src/pages/HowToPlay` | The in-game manual |

### Scope of this module

To avoid counting the same work twice:

- **Online networking** (game server sessions, snapshots, server-side simulation, reconnection) belongs to the **Remote players** module.
- **Operator selection** belongs to the **Game customization** module.
- The enemy AI is part of the game and is **not** claimed as the AI Opponent module, which is about an AI player taking a player's place.

---

## Challenges

This section covers the technical challenges the module addresses. Each member's personal challenges are described under Individual Contributions in the README.

- **Generating playable levels.** Random layouts have to stay connected and fair: a minimum number of rooms, doorways that never block hallways, and enemies spread over the rooms.
- **Guaranteeing solvable combat.** Every target number has to be reachable with the cards in hand, under the operator constraints, without division by zero and without floating-point comparison errors.
- **Animations in step with the combat logic.** Dealing, selecting, attacking and taking damage are chains of Phaser tweens, and the next step of the combat must wait until the animation before it has finished. The animation layer wraps the combat and layout handlers without them depending on it, and the buttons are disabled while a chain is running (#44, #58).
- **Believable enemies.** The enemies need readable, stable behavior (wandering, spotting, chasing, giving up and returning) without becoming perfect pursuers.
- **A shared world for two players.** One camera has to follow both players, and the game has to handle one player dying or leaving early without trapping the other.
- **Two rendering systems in one game.** React and Phaser have separate lifecycles, and the interface has to stay in sync with the game state at any window size.

**Contributions**

- jboon: Phaser setup, player movement, dungeon generation, enemy AI and the game manager scene (#1, #4, #14, #20, #30).
- tmitsuya: Combat system: cards, deck and hand, equation evaluation, turns, target numbers, animations and selected operators (#5, #9, #15, #19, #23, #44, #58, #65).
- dlippelt: Local co-op, game UI, the React↔Phaser bridge and the How to Play manual (#26, #42, #53, #57, #63, #67, #75).
