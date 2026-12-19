*This project has been created as part of the 42 curriculum by bewong, jboon, dlippelt, tmitsuya, spyun.*

# Math Crawler

Math Crawler is a web-based dungeon crawler with a card-based combat system, developed as part of the final project of the 42 common core, ft_transcendence.

Inspired by games such as Slay the Spire, Math Crawler combines dungeon exploration, strategic combat and arithmetic challenges. Players explore dungeons, fight monsters by building mathematical equations, and progress through the levels alone or together with a friend in cooperative game modes.

Beyond developing a complete web application, the project focuses on teamwork, project management, software architecture, full-stack development, real-time communication and adapting to new technologies.

---

## Table of Contents

1. [Description](#description)
2. [Instructions](#instructions)
3. [Team Information](#team-information)
4. [Project Management](#project-management)
5. [Technical Stack](#technical-stack)
6. [Database Schema](#database-schema)
7. [Features List](#features-list)
8. [Modules](#modules)
9. [Individual Contributions](#individual-contributions)
10. [Resources](#resources)
11. [Known Limitations](#known-limitations)
12. [License and Credits](#license-and-credits)

---

## Description

**Math Crawler** is a cooperative dungeon crawler in which players use mathematical equations to fight monsters and progress through a series of dungeon levels.

Players explore procedurally generated dungeons. When a monster catches them, a turn-based card battle starts: the player is dealt number and operator cards and has 30 seconds to build an equation that hits one of up to three target numbers. Harder targets need more operators and deal more damage. Defeating every monster on a level unlocks the exit, and clearing all levels wins the game.

### Key Features

- **Dungeon exploration**: procedurally generated rooms and hallways, enemies that spot and chase the player, and an exit that unlocks once every enemy is defeated.
- **Card-based combat**: targets that need 1, 2 or 3 operators deal 2, 4 or 8 damage. Turns are timed, mana (MP) redraws the hand, and a hit protects the player from the enemy's next attack.
- **Three game modes**: single player, local co-op (two players on one keyboard) and online co-op (two players on separate computers, run by the server).
- **Game customization**: choose which operators are in play (at least one); addition and subtraction are the default.
- **In-game manual**: an illustrated How to Play page.
- **Accounts and social features**: password or Google sign-in, optional 2FA, profiles, friends with live online status, real-time chat, multiplayer lobbies and invitations, and permanent account deletion.

### Target Audience

- Ages 13+ who enjoy dungeon crawlers and light strategy.
- Players interested in practicing arithmetic through fast, repeatable challenges.

### Platform

Google Chrome (latest stable) on desktop. A keyboard is required to play; the application shows a warning on devices that might not have one.

---

## Instructions

### Prerequisites

| Tool | Notes |
|---|---|
| Docker Engine | All services run in containers. |
| Docker Compose | Used by the Makefile. |
| GNU Make | Entry point for all commands. |
| Python 3 | Used by `scripts/env.sh` to generate secrets on first setup. |

The containers use Node.js 22 (frontend build), Python 3.13 (backend), PostgreSQL 16 (database) and Caddy 2 (HTTPS reverse proxy and static frontend); none of these need to be installed on the host.

### Configuration

- **`.env`** (committed): non-sensitive settings only, such as the database name, the public Google client ID and the public origin. It contains no passwords or keys.
- **`.env.secrets`** (ignored by Git): credentials and keys. `make` creates it and generates the secrets (`POSTGRES_PASSWORD`, `DATABASE_URL`, `SECRET_KEY` and the two 2FA keys). A template is provided in `.env.secrets.example`.

**HTTPS.** Caddy is the only service with a port on the host. By default the application runs at `https://localhost:8443` (`HTTPS_PORT=8443`, `PUBLIC_ORIGIN=https://localhost:8443`), and the API is served under `/api`. Caddy issues the TLS certificate from its own local CA, which is kept in a Docker volume. By default the frontend is built into the proxy image and served by Caddy as static files; `make dev` runs the Vite dev server behind Caddy instead.

**Google sign-in (optional).** Create an OAuth web client in the [Google Cloud Console](https://console.cloud.google.com/), set `GOOGLE_CLIENT_ID` in `.env` and `GOOGLE_CLIENT_SECRET` in `.env.secrets`, and register the redirect URI `https://localhost:8443/api/auth/google/redirect/callback` exactly. Never commit the client secret.

### Run the project

1. **Clone the repository.**

   ```sh
   git clone https://github.com/dplippelt/ft_transcendence.git
   cd ft_transcendence
   ```

2. **Build and start the application with a single command.** It creates the environment files and secrets, builds the images, starts all services and exports Caddy's CA certificate as `caddy-root.crt`.

   ```sh
   make
   ```

3. **Trust the local certificate.** Import `caddy-root.crt` as a trusted root CA in your operating system or browser. This is a one-time step unless the CA volume is removed.

4. **Open the application** at [https://localhost:8443](https://localhost:8443). The interactive API documentation is at [https://localhost:8443/api/docs](https://localhost:8443/api/docs).

5. **Configure Google sign-in (optional).** Set `GOOGLE_CLIENT_ID` in `.env` and `GOOGLE_CLIENT_SECRET` in `.env.secrets` (see Configuration above), then run `make` again.

6. **Existing installations only: apply database migrations before starting.**

   ```sh
   make stop
   make migrate-db
   ```

   Warning: some migrations are destructive (for example, of two usernames that differ only in capitalization, the newer is renamed to `<username>_<id>`). Back up important data first.

7. **Stop the application** with `make down`. Data is kept; `make` starts it again.

### Useful commands

| Command | Description |
|---|---|
| `make dev` | Run in development mode: Vite dev server with hot reload and backend auto-reload. `make up` switches back to production mode. |
| `make re` | Rebuild, validate and restart the application. |
| `make check` | Run frontend and backend validation (build, imports, Ruff). |
| `make test-all` | Run the backend and frontend test suites. |
| `make test` / `make test-frontend` | Run only the backend or only the frontend tests. |
| `make migrate-db` | Apply pending database migrations. |
| `make reset-db` | Remove the database volume and restart. **Destructive.** |
| `make fclean` | Remove containers, volumes and local data. **Destructive.** |

The Makefile lists all other targets, including test subsets per feature (`make test-auth`, `make test-combat`, …) and maintenance tasks such as `make rotate-2fa-key`.

---

## Team Information

[To team: confirm the roles below]

| Member | Login | Role(s) | Responsibilities |
|---|---|---|---|
| Bell Wong | bewong | Project Manager, Full-stack Developer | Team coordination and planning. Authentication (password, Google OAuth, 2FA), user management, API integration, real-time notifications and presence, security, testing and CI. |
| José Boon | jboon | Product Owner, Developer | Product vision and priorities. Phaser setup, dungeon generation and enemy AI, the authoritative game server. |
| Dominique Lippelt | dlippelt | Tech Lead, Developer | Design system and frontend structure, application pages and UI components, the in-game UI and the React↔Phaser bridge, local co-op and game customization. |
| Takato Mitsuya | tmitsuya | Developer | The combat system, and online co-op synchronization: server-side combat, state sync, reconnection and lobby/game-session coordination. |
| Seungah Pyun | spyun | Developer | FastAPI structure, user, chat and lobby endpoints and schemas, rate limiting, backend CI and the HTTPS reverse proxy. |

---

## Project Management

- **Product requirements first.** Before implementation, the team wrote a Product Requirements Document (PRD) covering the game, its features and the selected modules, which served as the shared reference.
- **Division by layer.** Each technical area had a lead and supporting members:

| Area | Lead | Support |
|---|---|---|
| Frontend UI, design system, in-game UI and React↔Phaser bridge | dlippelt | bewong, spyun (API integration), tmitsuya |
| Dungeon (exploration, map generation, enemies), client and server | jboon | tmitsuya |
| Combat, client and server | tmitsuya | jboon, dlippelt (UI) |
| Local co-op | dlippelt | tmitsuya |
| HTTP and API integration, user management | bewong | spyun |
| Real-time communication | tmitsuya (game), bewong (social) | spyun, jboon |
| API and database access | spyun | bewong |
| Infrastructure (Docker, configuration, deployment) | bewong | dlippelt, spyun |

- **Sub-teams and code review.** Each feature was handled by at least two members: the lead and a reviewer who knew the context. Over the project the team opened 99 pull requests and submitted 323 reviews; on 44 pull requests a reviewer requested changes before approving.
- **Task management.** PRD features became Linear tickets (`FT-xxx`). Each ticket was implemented on its own branch and merged through a reviewed GitHub pull request, with CI on every pull request.
- **Parallel development.** Pages were often built against mock data while the endpoints were being written, and connected once the API was ready.
- **Meetings.** The whole team met weekly to report progress and decide design changes; sub-teams met whenever they needed to.
- **Tools.** Google Docs (PRD), Linear (tasks), Git and GitHub (pull requests and reviews), GitHub Actions (CI), Google Meet (meetings) and Slack (day-to-day communication).

---

## Technical Stack

| Layer | Technologies | Why |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, React Router 7, Sass (SCSS modules) | Reusable, typed UI components; a custom design system that matches the game's pixel-art look. |
| Game | Phaser 4, mersenne-twister | A dedicated 2D game framework. React draws the menus and HUD on top of the Phaser canvas, and the same seeded generator as Python lets client and server build identical maps. |
| Backend | FastAPI, Pydantic, SQLAlchemy 2.0, Psycopg | Async REST and WebSockets, request validation and generated OpenAPI documentation in one framework. |
| Database | PostgreSQL 16 | Relational data with foreign keys, cascading deletes, unique and check constraints, and transactions with row-level locking. |
| Real-time | WebSockets, authoritative game server | Instant updates without polling. The server runs online games at a fixed tick rate, so both players see the same state and clients cannot change the outcome. |
| Security | PyJWT, pwdlib (Argon2), google-auth, PyOTP, cryptography, Caddy | Token authentication, password hashing, Google sign-in, TOTP 2FA with encrypted secrets, and HTTPS. |
| Infrastructure | Docker Compose, Caddy 2, GNU Make | A reproducible environment started with one command, behind a single HTTPS entry point. |
| Quality | GitHub Actions, pytest, HTTPX, Vitest, Ruff, Vulture | Linting, backend tests against PostgreSQL and frontend tests on every pull request. |

**React↔Phaser bridge.** React and Phaser communicate through a shared event bus with request/response events: React requests game state (HP, MP, target numbers, turn time, level) and sends player actions, and each Phaser scene registers its matching listeners in one place. The game also survives navigation to the friends, profile, manual and legal pages, so it keeps running in the background while the player visits them.

---

## Database Schema

```mermaid
erDiagram
    users ||--o{ auth_accounts : "signs in with"
    users ||--o{ two_factor_recovery_codes : has
    users ||--o{ friend_requests : "sends / receives"
    users ||--o{ friendships : "is part of"
    users ||--o{ chat_messages : "sends / receives"
    users ||--o| lobby_members : "is in (max 1)"
    lobbies ||--o{ lobby_members : has
    lobbies ||--o{ lobby_messages : has
    lobbies ||--o{ lobby_invitations : has
    users ||--o{ lobby_invitations : "invites / is invited"
    users ||--o{ websocket_tickets : has
    users ||--o{ google_oauth_flows : starts
```

&nbsp;

| Table | Purpose and key fields |
|---|---|
| `users` | Central entity: `username` (unique regardless of capitalization), `display_name`, `avatar_url` (relative path), 2FA state with an encrypted secret. |
| `auth_accounts` | One row per sign-in method (`local` with an Argon2 password hash, or `google`). |
| `two_factor_recovery_codes` | Single-use recovery codes, stored as HMAC hashes. |
| `friend_requests`, `friendships` | The user pair is stored in a fixed order and is unique, so there is at most one request or friendship per pair. |
| `chat_messages` | 1:1 messages with read status, indexed for conversation queries. |
| `lobbies`, `lobby_members`, `lobby_messages`, `lobby_invitations` | Lobbies with unique names, at most one lobby per user, lobby chat, and expiring single-use invitations. |
| `websocket_tickets` | Single-use tickets (30 seconds, stored as SHA-256 hashes) that authenticate WebSocket connections. |
| `google_oauth_flows` | Server-side state of the Google sign-in flow with PKCE (expires after 10 minutes). |

Every foreign key to `users` uses `ON DELETE CASCADE`, so deleting an account removes all related data in one transaction. Game sessions live in the game server's memory, not in the database. Schema changes are applied with the SQL migrations in `services/backend/migrations`.

---

## Features List

| Feature | Description | Member(s) |
|---|---|---|
| Web interface and design system | Landing page, menus, settings, side bar, popups, 404 page; shared palette, fonts, mixins and 20+ reusable components. | dlippelt (UI), bewong (integration) |
| Dungeon exploration | Generated rooms and hallways, enemies that spot and chase players, an exit that unlocks when the level is cleared. | jboon, tmitsuya |
| Card-based combat | Weighted deck, equation evaluation, combos, solvable target numbers, animations and timed turns. | tmitsuya, jboon |
| Game UI and React↔Phaser bridge | HP and MP bars, combat buttons, turn timer, target numbers, level indicator, game menu (pauses the timer) and game over screen. | dlippelt (tmitsuya: online variant) |
| Single player and local co-op | Play alone, or two players on one keyboard with a shared camera and co-op rules for death, revival and the exit. | jboon, tmitsuya, dlippelt (local co-op) |
| Online co-op | Two players on separate computers; the server runs the map, physics, enemies and combat, with reconnection and resume from the lobby. | tmitsuya, jboon |
| Game customization | Choose which operators appear in combat, before each game or on the Settings page; remembered per user. Online co-op uses the host's choice. | dlippelt, tmitsuya |
| How to Play manual | Illustrated manual with zoomable images. | dlippelt |
| Authentication | Username and password, Google sign-in with PKCE (link and unlink), TOTP 2FA, and session expiration handling. | bewong, spyun (UI: dlippelt) |
| Profiles and friends | Own and public profiles with avatar upload, friend requests, and live online status. | bewong, dlippelt, spyun |
| Chat | Real-time 1:1 chat between friends with persistent history. | spyun, dlippelt, bewong |
| Lobbies and invitations | Create, browse and join lobbies, lobby chat, host handover, and expiring invitations. A single-player game cannot be started from inside a lobby. | spyun, bewong, tmitsuya, dlippelt |
| Account deletion | Permanently delete the account and all related data; friends are updated in real time. | bewong, dlippelt (UI) |
| Legal pages | Privacy Policy and Terms of Service, linked from the sign-up and login forms, and from the footer on every non-game page. | dlippelt |
| Validation and rate limiting | Shared input rules in frontend and backend; rate limits on login, registration and invitations. | bewong, dlippelt, spyun |
| HTTPS and CI | Caddy HTTPS entry point; GitHub Actions for the backend and frontend. | spyun, bewong |

---

## Modules

| # | Category | Type | Module | Points | Member(s) | Details |
|---|---|---|---|---|---|---|
| 1 | Web | Minor | Use a frontend framework (React) | 1 | dlippelt, bewong | [frontend-framework.md](docs/modules/frontend-framework.md) |
| 2 | Web | Minor | Use a backend framework (FastAPI) | 1 | spyun, bewong | [backend-framework.md](docs/modules/backend-framework.md) |
| 3 | Web | Major | Real-time features using WebSockets | 2 | bewong, spyun, tmitsuya, jboon | [websockets.md](docs/modules/websockets.md) |
| 4 | Web | Major | User interaction (chat, profile, friends) | 2 | bewong, spyun, dlippelt | [user-interaction.md](docs/modules/user-interaction.md) |
| 5 | Web | Minor | Use an ORM for the database | 1 | spyun, bewong | [orm.md](docs/modules/orm.md) |
| 6 | Web | Minor | Custom design system (10+ reusable components) | 1 | dlippelt | [design-system.md](docs/modules/design-system.md) |
| 7 | User Management | Major | Standard user management and authentication | 2 | bewong, spyun, dlippelt | [standard-user-management.md](docs/modules/standard-user-management.md) |
| 8 | User Management | Minor | Remote authentication with OAuth 2.0 | 1 | bewong | [oauth.md](docs/modules/oauth.md) |
| 9 | User Management | Minor | Two-factor authentication (2FA) | 1 | bewong | [two-factor-auth.md](docs/modules/two-factor-auth.md) |
| 10 | Modules of choice | Major | Cooperative dungeon crawler (complete web-based cooperative game) | 2 | jboon, tmitsuya, dlippelt | [custom-cooperative-game.md](docs/modules/custom-cooperative-game.md) |
| 11 | Gaming and UX | Major | Remote players | 2 | tmitsuya, jboon | [remote-players.md](docs/modules/remote-players.md) |
| 12 | Gaming and UX | Minor | Game customization options | 1 | dlippelt, tmitsuya | [game-customization.md](docs/modules/game-customization.md) |
|  |  |  | **Total** | **17** |  |  |

Module 10 is our custom module. The listed "complete web-based game" module requires users to play against each other, while Math Crawler is cooperative. Its document explains why we chose it, the technical challenges it addresses, the value it adds and why it deserves Major status. Each module's document in `docs/modules/` describes why we chose it, how it was implemented and its technical challenges.

---

## Individual Contributions

Pull request numbers are given as evidence; the module documents describe the work per module.

### bewong

- **Contributions**:
   - **Project management:** Team coordination, project planning, task prioritization, dependency management and code reviews.
   - **Authentication and security:** Registration and login (#8, #11), password management (#32), Google account linking (#28, #33), server-side OAuth with PKCE (#93), and two-factor authentication (#50, #56).
   - **User management:** Friends backend (#18), profiles and avatar upload (#35, #41), presence and real-time friend updates (#76, #80, #88), and permanent account deletion (#112).
   - **Frontend/backend integration:** Authentication, profiles, friends and lobbies (#25, #62), including refactoring frontend logic and shared application state.
   - **Real-time communication:** Lobby invitations and notifications (#68, #70, #77), shared WebSocket communication (#79) and single-use authentication tickets (#83).
   - **Application stability and security:** Session expiration (#101), game-mode restrictions (#103), input validation (#91, #92) and browser history navigation (#115).
   - **Infrastructure and quality assurance:** Environment configuration, secret management, PostgreSQL testing (#81), frontend tests and frontend CI (#104).

- **Challenges**:
   - **Software architecture and separation of concerns.** Establishing clear boundaries between the frontend, backend, communication layer and game engine was challenging, particularly with multiple developers working in parallel. I addressed this by centralizing shared logic, defining state ownership and component responsibilities, and separating communication and authentication logic from UI-specific behavior.
   - **Adapting to project requirements.** Some initial implementations required architectural changes as we clarified the project requirements and technical constraints. Google authentication was refactored from a frontend-driven implementation into a backend-driven OAuth 2.0 authorization code flow with PKCE, while maintaining compatibility with account linking and 2FA. This introduced additional backend complexity but provided clearer responsibility boundaries and greater control over the authentication flow.
   - **Security and trust boundaries.** Authentication and real-time communication introduced concerns around credential handling, token exposure, authorization and secret protection. I addressed these through backend-controlled authentication, short-lived single-use WebSocket tickets, encrypted TOTP secrets, HMAC-hashed recovery codes and independent backend validation. These decisions required balancing security, usability and implementation complexity.
   - **Application state and lifecycle management.** Authentication, browser navigation, lobby membership and game sessions have interconnected but distinct lifecycles. Browser history navigation could unintentionally trigger lobby joins or restart games, while account deletion required considering both persistent data and active application state. I addressed these challenges by clarifying state ownership, separating navigation from intentional user actions, and coordinating cleanup across application components.
   - **Testing and architectural trade-offs.** SQLite-based tests did not adequately represent PostgreSQL behavior, particularly database constraints and concurrent operations. I moved backend testing to PostgreSQL, accepting additional infrastructure overhead for more representative tests, and introduced frontend regression tests. I also evaluated the impact of automatic session renewal on HTTP authentication, WebSocket connections and multiplayer sessions, prioritizing centralized session expiration handling over a larger refactor to reduce integration risk.

### jboon

- **Contributions**:
   - Phaser setup (#1) and player movement (#4).
   - Procedural dungeon generation with a weighted tile randomizer (#14), and its port to Python with a shared seeded generator (#69).
   - Component-based game objects and enemy AI as a finite-state machine (#20), and the game manager scene for levels, spawning and the exit (#30).
   - The authoritative game server: sessions and connection management (#47), the physics world with continuous collision detection and the server game scene (#105), and enemy spawning (#106).
- **Challenges**: 
   - **Procedural map generator:** Building the map generator was one of the main challenges. Each room layout needed an entrance, an exit, and spawn points for enemies. I used randomizers driven by configurations to produce these layouts, so I didn't have to build levels by hand. The hardest part was keeping the client and server generators in parity. They are written in different languages, so the server provided a random seed that both sides used. Verifying this was tricky, because two layouts could look the same while a subtle bug made them differ in some cases.
   - **Authoritative game server:** For online multiplayer, the game server had to be the source of truth. Players connecting and disconnecting at the same time caused race conditions when registering websockets, and I fixed this with asyncio locks. I also had to manage coroutines and clean up each game session properly. Translating TypeScript to Python wasn't hard in itself, but it required close attention to how the two languages handle data structures, because the differences can cause subtle bugs. For example, a TS Set didn't map cleanly to a Python set, which caused the layout mismatch described above. Keeping the client and server versions in parity took ongoing effort.
   - **Management of time and priorities:** I did an internship during this project, which slowed my progress considerably. Progress on the game server picked up again once I asked Takato for help. With his input, the server became more structured and was properly implemented, so the frontend could process the snapshots. This freed me to focus on the missing game scene and the features that had to run on the backend. 
   

### dlippelt

- **Contributions**:
   - **Frontend structure and design system**: the Sass setup with a shared palette, fonts and mixins (#3), reusable components, contexts for auth, user, friends and chat (#10, #17), and back navigation based on browser history (#66).
   - **Application pages**: landing, login and sign-up, main menu, settings, profile, friends, chat side bar, multiplayer, lobby browser, lobby and 404 pages (#3, #10, #12, #16, #21, #27), the How to Play manual (#75), legal pages and the account deletion UI (#98), and username-based public profile URLs including their backend lookup (#100). Many pages were built against mock data first; spyun and bewong later connected them to the backend.
   - **Game UI and React↔Phaser bridge**: the in-game menu with a game that survives route changes (#26), HP and MP bars, combat buttons, backgrounds, game over screen and turn timer (#42, #53), target numbers (#57, #63), and the level indicator (#75).
   - **Local co-op**: two players on one keyboard with a shared camera (#67).
   - **Game customization**: players choose which operators appear in combat, in a popup before each game or on the Settings page. The choice is saved per user in local storage and passed to single-player and local co-op games through the game URL; guests always play with the default operators (#61, #64, #85).
- **Challenges**:
   - **Race conditions between React and Phaser.** Clicking Attack quickly during an animation could attack several times and crash the game, and HP and MP bars could mount before the Phaser objects they read from existed. I moved all combat listeners for the bridge into the combat scene, made the bars poll Phaser every frame and made pending requests cancellable on unmount. Polling costs a little work every frame, but the bars can no longer miss a change.
   - **Keeping the game running behind other pages.** React Router unmounts a page when you leave it, so opening Friends mid-fight ended the run. Once moved outside the router, the game kept running but still captured WASD and Escape while hidden, and overlays such as the turn timer lost their state. Keyboard capture now switches off while the game is hidden or the chat is focused, and overlays ask Phaser for the current state when they remount. A list of allowed routes decides where the game survives; pages that could change it, such as Settings, end it instead.
   - **Keeping two turn timers in step.** Phaser's timer decides when a turn ends, but the visible bar is a CSS animation in React, and the two fell out of step: Escape during the enemy's turn brought the bar back, and switching tabs only paused the game during combat. I kept Phaser's timer as the only source of truth: the bar restarts from the elapsed time Phaser reports, and pause and blur handling moved into the game manager scene so it covers every scene.
   - **A shared camera for local co-op.** The camera follows the midpoint between both players, and a tether stops them from moving more than a screen apart. Updating the camera in update() left it a frame behind the sprites, making them ghost, because Phaser syncs physics positions afterwards; it now moves just before rendering. When a player died or exited, enemies kept chasing the hidden dead player and the survivor stayed tethered to their last position. Dead players are now removed, and the tether is released as soon as either player dies or exits.

### tmitsuya

- **Contributions**:
   - **Combat system (single player)**: cards, a dynamically weighted deck and hand (#5, #9, #19), equation evaluation (#15), turn flow (#23), the layout manager and tween-based combat animations (#44), with the guard rule (#44), solvable target numbers with combos (#58) and the selected operators in combat (#65).
   - **Game server, combat:** a Python port of the combat system that runs inside the fixed-tick game loop and records every change as an ordered event for the client (#78), and the host’s operator setting in online games (#109).
   - **Online co-op client**: the game socket and session hooks (#71), the combat and dungeon scenes rendered from server snapshots, with interpolated movement and event playback (#82, #84, #89), and fixes to the online combat controls (#110).
   - **Connection handling:** single-use tickets for the game socket (#97), reload fixes (#96), the connection overlay with automatic reconnection (#102), and slow-connection improvements (#113).
   - **Lobby and game session:** resume, leave and host handover while a game is running (#99).
   - **End of the online game:** the win and lose conditions decided by the server (#121), and moving the surviving players to the next level with HP and MP restored (#123).
   - **Code review:** reviewed 36 pull requests by other members, mainly game scene and the game server and frontend/backend features.
   - **Documentation**: the initial README and its structure (#94).
- **Challenges**:
   - **Generating varied but playable hands**. Sampling cards from fixed weights often dealt the same value several times or a hand without operators. I made the generation dynamic: every card drawn lowers the weight of its value, the weights are normalized with a softmax, and every hand is guaranteed at least one operator and two numbers. On top of that, target numbers are only built from formulas the hand can reach, with limited retries, a valid fallback and no division by zero (#9, #19, #58).
   - **Keeping animations in step with the combat logic.** Dealing, selecting, attacking and taking damage are chains of Phaser tweens, and the next step of the combat must not run before the animation has finished. Otherwise the screen showed a state the logic had already left: for example, clicking redraw quickly made a card jump to a selection slot for a moment before moving back to the hand. I chained the steps through the tweens’ completion callbacks and disabled the attack and redraw buttons while a chain is running (#44, #58, #110).
   - **Separation of concerns in tightly coupled code.** Turn flow, cards, layout and animation all react to the same actions, so they easily end up depending on each other. I split them into CombatManager (rules and turns),CardManager (the card hand and selection), CombatExecuteManager (evaluation, combos and target numbers), CombatLayoutManager (positions), and CombatAnimation (tweens). The animation layer wraps the other managers’ handlers, so they do not depend on it. Shared card-manager and view interfaces later left the online mode reuse the same views (#44, #78).
   - **One game, two languages.** Single player runs in the browser in TypeScript, while online co-op must run on the authoritative server in Python. I ported the deck, target numbers, equation evaluation, turns and damage to Python with the same rules. Because the server cannot wait for client animations, turns became fixed windows of ticks, and every state change became an event that the client plays back (#78).
   - **Rendering in sync with fixed-rate snapshots**.The server sends 20 snapshots per second, while the browser draws at the screen’s frame rate. Characters move towards the latest server position with linear interpolation. Combat events carry sequence numbers and are queued and played one after another. When the client misses events, falls too far behind or the tab is hidden, it jumps to the full state instead of replaying animations (#82, #84, #89, #96).
   - **Keeping time and coping with slow networks.** The game loop slept one tick minus its work time, so it ran slightly slower than the clients sent actions and the action queues kept growing. On slow connections, snapshots were also bigger than the bandwidth, and one slow player delayed the other. I switched to fixed ticks from accumulated real time shrank the snapshots (about 1.8kB in combat, 350 B in the dungeon) and gave every connection its own sender task (#113).
   - **Reconnection and lobby lifecycle.** After a reconnect, the server dropped every action because the sequence numbers did not restart, and a player who resumed alone got a frozen game. I reset the sequence on (re)connect, let close codes decide when to reconnect, and kept lobbies and game sessions in sync (#96, #99, #102).

### spyun

- **Contributions**:
   - The FastAPI project structure (#2), user endpoints (#24) and friend-gated real-time chat (#22).
   - Lobbies, lobby chat and invitations (#34, #36, #39).
   - Rate limiting (#43, #45, #48), API error codes (#49, #54) and a chat index (#52).
   - Connecting the friends and chat pages to the API (#29, #55).
   - The backend CI (#60), HTTPS through a Caddy reverse proxy (#95), a single make command to start the whole application (#117), and a production mode with `make dev` for development (#118).
- **Challenges**:
   - Concurrent lobby joins and creates. Two users joining at the same time could both pass the member-count check and leave a lobby with three members, and creates for "Lobby" and "lobby" could both succeed because the database's unique check is case-sensitive. I fixed the join race by locking the lobby row with SELECT … FOR UPDATE before checking and inserting, so concurrent joins now run one at a time (#34).
   - Rate limiter growth and races. The first invite limiter kept an unsorted list of timestamps per key, which grew without bound and was not safe under concurrent requests. I replaced it with an O(1) fixed-window counter per key and fixed two races found in review (#43, #45, #48).
   - Authenticating WebSockets. Browsers cannot set custom headers on the WebSocket handshake, so the chat socket first took the token as a query parameter, sharing its lookup with HTTP authentication (#22). bewong later replaced this with single-use tickets.
   - Keeping client addresses behind the proxy. Behind Caddy, every request comes from the proxy's address, which would merge all users into one rate-limit bucket. The backend now trusts forwarded headers, which is only safe because Caddy is the only service with a published port (#95).

---

## Resources

### References

1. [React](https://react.dev) and [React Router](https://reactrouter.com) documentation.
2. [Phaser documentation](https://docs.phaser.io): scenes, game objects, tweens and cameras.
3. [FastAPI](https://fastapi.tiangolo.com) and [SQLAlchemy](https://docs.sqlalchemy.org) documentation.
4. [Google OAuth 2.0](https://developers.google.com/identity/protocols/oauth2), [Google OpenID Connect API Reference](https://developers.google.com/identity/openid-connect/reference), [RFC 7636 (PKCE)](https://datatracker.ietf.org/doc/html/rfc7636) and [RFC 6238 (TOTP)](https://datatracker.ietf.org/doc/html/rfc6238).
5. [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org): authentication and application security.
6. [Source Multiplayer Networking](https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking) and [Fix Your Timestep!](https://gafferongames.com/post/fix_your_timestep/): authoritative servers, interpolation and fixed-tick loops.
7. [Docker](https://docs.docker.com), [Caddy](https://caddyserver.com/docs/) and [MDN Web Docs](https://developer.mozilla.org).
8. [pytest](https://docs.pytest.org) and [Vitest](https://vitest.dev) documentation.

[To team: add the references you actually used and remove any you did not]

### Use of AI

[To team: describe how you used AI tools, for which tasks and which parts of the project.]

- **bewong**: AI tool was used as an learning assistants throughout the project. It supported architectural discussions, understanding unfamiliar technologies,  exploring implementation alternatives  and helping identify potential edge cases.
- **jboon**: I used AI for research, debugging, code design, and translating code from TypeScript to Python. It worked well as an alternative to reading the Phaser docs. It gave me code examples and explanations of how Phaser objects work, which helped me build the Game Scene and its related Game Objects. It also helped me explore algorithms for procedural dungeon generation, build a state machine, and understand how an authoritative server works and what it looks like. Finally, it was a great tool for translating specific object types, data structures, and code from TypeScript to Python for the backend.
- **dlippelt**: I used AI tools to learn unfamiliar frameworks and concepts, explore and compare approaches, and discover edge cases. I also used them for debugging, for reviewing my code after the first implementation (checking their suggested fixes before applying them), and for writing pull request descriptions. I generated the menu and combat backgrounds and the Attack and Redraw button icons with an AI image generator.
- **tmitsuya**: I used Claude Code as an assistant for the online co-op game:
   - Design discussions (server-authoritative architecture in combats, fixed-tick game loop, snapshot / event synchronization, interpolation)
   - Code proposals that were then reviewed, rewritten and integrated by hand (backend combat logic, multiplayer scenes and synchronization on the frontend);
   - Additional code review of pushed branches, debugging help, and refining wording for pull request descriptions and commit messages.
   - All AI-assisted code was read, tested and often restructured.
- **spyun**: For the backend and infrastructure, I used AI tools to learn new technologies, compare approaches and double-check my code for edge cases. I reviewed and tested everything myself before committing.

---

## Known Limitations

1. **Browsers and devices**: Google Chrome on desktop is the supported setup. Firefox and Safari were tested during development but not fully verified. A keyboard is required.
2. **Sessions**: Access tokens expire after 180 minutes, and automatic session renewal is not implemented. Users must authenticate again when their session expires. The frontend handles session invalidation centrally. Existing WebSocket connections are authenticated at connection time but are not independently revalidated against token expiration throughout their lifetime.
3. **Online co-op**: two players per game. Sessions are kept in memory, so restarting the backend ends running games. After five failed reconnection attempts the client offers a way back to the lobby.
4. **Refresh during a game**: refreshing during a single-player or local co-op game starts a new game, because that state only lives in the browser. An online co-op game reconnects to the running session.
5. **HTTPS**: the certificate comes from Caddy's local CA and must be trusted manually.
6. **Game length**: the dungeon currently has two levels.

---

## License and Credits

- Math Crawler was developed by bewong, jboon, dlippelt, tmitsuya and spyun as part of the 42 curriculum.
- Fonts: m6x11plus by Daniel Linssen (itch.io); Cinzel, Cinzel Decorative, Crimson Pro and Lato (Google Fonts).
- Icons: [Lucide](https://lucide.dev) (ISC License, © Lucide Icons and Contributors).
- Dungeon tileset, knight (player 1) and skeleton sprites: Bitcrawl - Roguelike Free Pixelart Assets by aamatniekss (itch.io).
- Soldier (player 2) sprite: Tiny RPG Character Asset Pack 01 v2.0 (free Soldier & Orc version) by Zerie (itch.io).
- Combat knight: Valiant Knight - Pixel Art Asset Pack by unTied Games (itch.io), via Phaser's examples.
- Combat enemy (mummy): from Metal Slug (SNK), via Phaser's examples.
