*This project has been created as part of the 42 curriculum by bewong, jboon, dlippelt, tmitsuya, spyun.*

# Math Crawler

Math Crawler is a web-based dungeon crawler with a card-based combat system, developed as part of the final project of the 42 common core, ft_transcendence.

Inspired by games such as Slay the Spire, Math Crawler combines dungeon exploration, strategic combat and arithmetic challenges. Players can explore dungeons, fight monsters by building mathematical equations, and progress through different levels in single-player or cooperative game modes.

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

- **Dungeon exploration:** procedurally generated rooms and hallways, enemies that spot and chase the player, and an exit that unlocks once every enemy is defeated.
- **Card-based combat:** targets that need 1, 2 or 3 operators deal 2, 4 or 8 damage. Turns are timed, mana (MP) redraws the hand, and a hit protects the player from the enemy's next attack.
- **Three game modes:** single player, local co-op (two players on one keyboard) and online co-op (two players on separate computers, run by the server).
- **Game customization:** choose which operators are in play. Addition and subtraction are always included.
- **In-game manual:** an illustrated How to Play page.
- **Accounts and social features:** password or Google sign-in, optional 2FA, profiles, friends with live online status, real-time chat, multiplayer lobbies and invitations, and permanent account deletion.

### Target Audience

- Ages 13+ who enjoy dungeon crawlers and light strategy.
- Players interested in practicing arithmetic through fast, repeatable challenges.

### Platform

Google Chrome (latest stable) on desktop. A keyboard is required to play.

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
- **`.env.secrets`** (not committed): credentials and keys. make creates and generates the secrets (`POSTGRES_PASSWORD`, `DATABASE_URL`, `SECRET_KEY` and the two 2FA keys). A template is provided in .env.secrets.example.

During initial setup, `scripts/env.sh` creates `.env.secrets` if it does not already exist and generates the required secrets, including:

- `POSTGRES_PASSWORD`
- `DATABASE_URL`
- `SECRET_KEY`
- `TWO_FACTOR_ENCRYPTION_KEY`
- `TWO_FACTOR_RECOVERY_HMAC_KEY`

Existing secrets are preserved between application restarts. The `.env.secrets` file must not be committed to version control.

#### HTTPS configuration

Caddy is the only service with a port on the host. By default the application runs at `https://localhost:8443` (`HTTPS_PORT=8443`, `PUBLIC_ORIGIN=https://localhost:8443`), and the API is served under `/api`. Caddy issues the TLS certificate from its own local Certificate Authority (CA), which is kept in a Docker volume. By default the frontend is built into the proxy image and served by Caddy as static files; make dev runs the Vite dev server behind Caddy instead.

`FRONTEND_ORIGIN` and `GOOGLE_REDIRECT_URI` are derived from `PUBLIC_ORIGIN`, ensuring consistent configuration across application services.

#### Google authentication (optional)

Google sign-in uses a redirect-based OAuth 2.0 flow. To configure it for a local deployment, create an OAuth web client in the [Google Cloud Console]([https://console.cloud.google.com/](https://www.google.com/url?q=https://console.cloud.google.com/&sa=D&source=docs&ust=1796926741927037&usg=AOvVaw3BOSZsbFCKONn-3V4DIUiG)), set `GOOGLE_CLIENT_ID` in `.env` and `GOOGLE_CLIENT_SECRET` in `.env.secrets`, and register the redirect URI `https://localhost:8443/api/auth/google/redirect/callback` exactly. 

The OAuth client ID is public; the client secret must never be exposed in frontend code or committed to the repository.


### Run the project
1. **Clone the repository.**

   ```bash
   git clone https://github.com/dplippelt/ft_transcendence.git
   cd ft_transcendence
   ```

2. **Build and start the application with a single command.**

   It creates the environment files and secrets, builds the images, starts all services and exports Caddy's CA certificate as caddy-root.crt.

   ```bash
   make
   ```

3. **Trust the local certificate.**

   Import `caddy-root.crt` as a trusted root CA in your operating system or browser. This is a one-time step unless the CA volume is removed.

4. **Open the application**

   - Application: https://localhost:8443
   - Interactive API documentation: https://localhost:8443/api/docs

5. **Configure Google sign-in (optional).**

   Set `GOOGLE_CLIENT_ID` in `.env` and `GOOGLE_CLIENT_SECRET` in `.env.secrets` (see Configuration above), then run `make` again.

6. **Existing installations only:**

   Apply database migrations before starting.

   ```bash
   make stop
   make migrate-db
   ```

   Warning: some migrations are destructive (for example, of two usernames that differ only in capitalization, the newer is renamed to <username>_<id>). Back up important data first.

7. **Stop the application**

   ```bash
   make down
   ```

   Data is kept; `make` starts it again.

### Other useful commands

| Command | Description |
|---|---|
| `make dev` | Run in development mode: Vite dev server with hot reload and backend auto-reload. make up switches back to production mode. |
| `make re` | Rebuild, validate and restart the application. |
| `make check` | Run frontend and backend validation (build, imports, Ruff). |
| `make test-all` | Run the backend and frontend test suites. |
| `make test / make test-frontend` | Run only the backend or only the frontend tests. |
| `make migrate-db` | Apply pending database migrations. |
| `make reset-db` | Remove the database volume and restart. Destructive. |
| `make fclean` |  Remove containers, volumes and local data. Destructive. |

#### Setup and application lifecycle

| Command | Description |
|---|---|
| `make setup` | Initialize the environment and build the Docker images. |
| `make build` | Ensure the environment exists, prepare the frontend data directory and build Docker images. |
| `make up` | Create and start application containers in detached mode. |
| `make down` | Stop and remove application containers and networks while preserving persistent data. |
| `make start` | Start existing containers. |
| `make stop` | Stop running containers without removing them. |
| `make restart` | Restart existing containers. |
| `make re` | Stop and remove containers, rebuild images, run validation checks and start the application. |
| `make cert` | Export Caddy's local CA certificate as `caddy-root.crt`. |

#### Code quality and validation

| Command | Description |
|---|---|
| `make check` | Run frontend and backend validation checks. |
| `make check-frontend` | Build and validate the frontend. |
| `make check-backend` | Check Python compilation, application imports and backend linting. |
| `make lint-backend` | Check backend application and test code using Ruff. |
| `make lint-backend-fix` | Automatically fix supported Ruff violations. |
| `make dead-code` | Detect potentially unused Python code using Vulture. |

#### Testing

| Command | Description |
|---|---|
| `make test-all` | Run both backend and frontend test suites. |
| `make test` | Run the complete backend test suite. |
| `make test-auth` | Run authentication tests. |
| `make test-security` | Run security-related tests. |
| `make test-2fa` | Run two-factor authentication tests. |
| `make test-lobby` | Run multiplayer lobby tests. |
| `make test-friends` | Run friends management tests. |
| `make test-websocket` | Run WebSocket tests. |
| `make test-frontend` | Run the frontend test suite. |
| `make test-frontend-contexts` | Run frontend React context tests. |

#### Database and maintenance

| Command | Description |
|---|---|
| `make migrate-db` | Apply pending database migrations. Back up existing data before running. |
| `make check-users-table` | Run database checks related to the users table. |
| `make check-2fa-migration` | Run database checks related to the 2FA migration. |
| `make rotate-2fa-key` | Run the 2FA encryption key rotation procedure. |

#### Cleanup

| Command | Description |
|---|---|
| `make clean` | Stop and remove application containers while preserving persistent data. |
| `make reset-db` | Remove the PostgreSQL data volume and restart the application. **Destructive.** |
| `make fclean` | Remove containers, Docker volumes, local application data and frontend dependencies. **Destructive.** |
| `make fre` | Perform a complete cleanup, rebuild, validate and start the application. **Destructive.** |

**Warning:** `make reset-db`, `make fclean` and `make fre` can permanently remove application data.

If Caddy's CA volume is removed during cleanup, run `make cert` again and replace the previously trusted CA certificate with the newly generated one.

---

## Team Information

| Member | Login | Role(s) | Responsibilities |
|---|---|---|---|
| Bell Wong | bewong | Project Manager, Full-stack Developer | Team coordination and planning. Authentication (password, Google OAuth, 2FA), user management, API integration, real-time notifications and presence, security, testing and CI. |
| José Boon | jboon | Product Owner, Developer | Product vision and priorities. Phaser setup, dungeon generation and enemy AI, the authoritative game server. |
| Dominique Lippelt | dlippelt | Tech Lead, Developer | Design system and frontend structure, application pages and UI components, the in-game UI and the React↔Phaser bridge, local co-op and game customization. |
| Takato Mitsuya | tmitsuya | Developer | The combat system, and online co-op synchronization: server-side combat, state sync, reconnection and lobby/game-session coordination. |
| Seungah Pyun | spyun | Developer | FastAPI structure, user, chat and lobby endpoints and schemas, rate limiting, backend CI and the HTTPS reverse proxy. |

---

## Project Management

### Work organization

- **Product requirements first.** Before implementation, the team discussed the product concept and created a Product Requirements Document (PRD) covering the game, its features and the selected modules. This served as a shared reference throughout development.

- **Division by layer.** Responsibilities were divided into technical areas, each with a lead and supporting members:

  | Area | Lead | Support |
  |---|---|---|
  | Frontend UI, design system, in-game UI and React↔Phaser bridge | dlippelt | bewong, tmitsuya, spyun (API integration) |
  | Dungeon (exploration, map generation, enemies), client and server | jboon | tmitsuya |
  | Combat (card selection, attacks, turn switching, animations), client and server | tmitsuya | jboon, dlippelt (UI) |
  | Local co-op | dlippelt | tmitsuya |
  | HTTP and API integration, user management | bewong | spyun |
  | Real-time communication (WebSockets) | bewong (social), tmitsuya (game) | spyun (social), jboon (game) |
  | Backend | API and database access | spyun | bewong |
  | API and database access | spyun | bewong |
  | Infrastructure (Docker, configuration, deployment) | bewong | dlippelt, spyun |

- **Sub-teams and code review.** Each feature was handled by a sub-team of at least two members: the lead of that part, and the others who supported the work and reviewed the code. As a result, every piece of code was reviewed and discussed in detail by someone who knew the context.

- **Task management.** The features defined in the PRD were turned into Linear tickets, so the whole team could follow the progress of the project in one place. When a lead found that their part needed a new feature or change, they created the ticket themselves. Each ticket was implemented on its own branch and merged through a GitHub pull request after code review.

- **Weekly meeting.** Once a week, the whole team met to share progress: each member reported on their work in turn, so that everyone kept an overview of the whole project. Sub-teams also met on their own whenever they needed to discuss their feature in more detail.

- **Design changes.** When something had to change from the initial design, it was discussed and decided together at the weekly meeting.

### Tools

- **Google Docs** for writing and sharing the PRD and the README.
- **Google Meet** for weekly team meetings and technical discussions.
- **Linear** for task management.
- **Git and GitHub** for version control and repository hosting.
- **GitHub pull requests** for code review and merging.
- **GitHub Actions for Continuous Integration (CI)** for automating code validation and testing to help detect issues before integration.
- **Slack** for day-to-day communication.

---

## Technical Stack


| Layer | Technologies | Why |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, React Router 7, Sass (SCSS modules) | Reusable, typed UI components; a custom design system that matches the game's pixel-art look.
| Game | Phaser 4, mersenne-twister | A dedicated 2D game framework. React draws the menus and HUD on top of the Phaser canvas, and the same seeded generator as Python lets client and server build identical maps. |
| Backend | FastAPI, Pydantic, SQLAlchemy 2.0, Psycopg | Async REST and WebSockets, request validation and generated OpenAPI documentation in one framework. |
| Database | PostgreSQL 16 | Relational data with foreign keys, cascading deletes, unique and check constraints, and transactions with row-level locking. |
| Real-time | WebSockets, authoritative game server | Instant updates without polling. The server runs online games at a fixed tick rate, so both players see the same state and clients cannot change the outcome. |
| Security | PyJWT, pwdlib (Argon2), google-auth, PyOTP, cryptography, Caddy | Token authentication, password hashing, Google sign-in, TOTP 2FA with encrypted secrets, and HTTPS. |
| Infrastructure | Docker Compose, Caddy 2, GNU Make | A reproducible environment started with one command, behind a single HTTPS entry point. |
| Quality | GitHub Actions, pytest, HTTPX, Vitest, Ruff, Vulture | Linting, backend tests against PostgreSQL and frontend tests on every pull request. |

**React↔Phaser bridge.** React and Phaser communicate through a shared event bus with request/response events: React requests game state (HP, MP, target numbers, turn time, level) and sends player actions, and the Phaser scenes register the matching listeners in one place. The game survives route changes, so a game keeps running while the player visits other pages.

---

## Database Schema

| From | Relationship | To |
|---|---|---|
| users | signs in with (one to many) | auth_accounts |
| users | has (one to many) | two_factor_recovery_codes |
| users | sends / receives (one to many) | friend_requests |
| users | is part of (one to many) | friendships |
| users | sends / receives (one to many) | chat_messages |
| users | is in at most one (one to zero or one) | lobby_members |
| lobbies | has (one to many) | lobby_members |
| lobbies | has (one to many) | lobby_messages |
| lobbies | has (one to many) | lobby_invitations |
| users | invites / is invited (one to many) | lobby_invitations |
| users | has (one to many) | websocket_tickets
| users | starts (one to many) | google_oauth_flows |

| Table | Purpose and key fields |
|---|---|
| users | Central entity: username (unique regardless of capitalization), display_name, avatar_url (relative path), 2FA state with an encrypted secret. |
| auth_accounts | One row per sign-in method (local with an Argon2 password hash, or google). |
| two_factor_recovery_codes | Single-use recovery codes, stored as HMAC hashes. |
| friend_requests, friendships | The user pair is stored in a fixed order and is unique, so there is at most one request or friendship per pair. |
| chat_messages | 1:1 messages with read status, indexed for conversation queries. |
| lobbies, lobby_members, lobby_messages, lobby_invitations | Lobbies with unique names, at most one lobby per user, lobby chat, and expiring single-use invitations. |
| websocket_tickets | Single-use tickets (30 seconds, stored as SHA-256 hashes) that authenticate WebSocket connections. |
| google_oauth_flows | Server-side state of the Google sign-in flow with PKCE (expires after 10 minutes).

Every foreign key to users uses `ON DELETE CASCADE`, so deleting an account removes all related data in one transaction. Game sessions live in the game server's memory, not in the database. Schema changes are applied with the SQL migrations in `services/backend/migrations`.

---

## Features List

| Feature | Description | Member(s) |
|---|---|---|
| Web interface and design system | Landing page, menus, settings, side bar, popups, 404 page; shared palette, fonts, mixins and 20+ reusable components. | dlippelt (UI), bewong (integration) |
| Dungeon exploration | Generated rooms and hallways, enemies that spot and chase players, an exit that unlocks when the level is cleared. | jboon, tmitsuya |
| Card-based combat | Weighted deck, equation evaluation, combos, solvable target numbers, animations and timed turns. | tmitsuya, jboon |
| Game UI and React↔Phaser bridge | HP and MP bars, combat buttons, turn timer, target numbers, level indicator, game menu (pauses the timer) and game over screen. |  dlippelt, tmitsuya (online variant) |
| Single player and local co-op | Play alone, or two players on one keyboard with a shared camera and co-op rules for death, revival and the exit. | jboon, tmitsuya |
| Online co-op | Two players on separate computers; the server runs the map, physics, enemies and combat, with reconnection and resume from the lobby. | tmitsuya, jboon |
| Game customization | Choose the operators; stored in the game URL and remembered per user. | dlippelt, tmitsuya |
| How to Play manual | Illustrated manual with zoomable images. | dlippelt |
| Authentication | Username and password, Google sign-in with PKCE (link and unlink), TOTP 2FA, and session expiration handling. | bewong, spyun, dlippelt (UI) |
| Profiles and friends | Own and public profiles with avatar upload, friend requests, and live online status. | bewong, dlippelt, spyun |
| Chat | Real-time 1:1 chat between friends with persistent history. | spyun, dlippelt, bewong |
| Lobbies and invitations | Create, browse and join lobbies, lobby chat, host handover, and expiring invitations. A single-player game cannot be started from inside a lobby. | spyun, bewong, tmitsuya, dlippelt |
| Account deletion | Permanently delete the account and all related data; friends are updated in real time. | bewong, dlippelt (UI) |
| Legal pages | Privacy Policy and Terms of Service, linked from the sign-up and login forms. | dlippelt |
| Validation and rate limiting | Shared input rules in frontend and backend; rate limits on login, registration and invitations. | bewong, dlippelt, spyun |
| HTTPS and CI | Caddy HTTPS entry point; GitHub Actions for the backend and frontend. | spyun, bewong |

---

## Modules

| # | Category | Type | Module | Points | Member(s) | Details |
|---|---|---|---|---|---|---|
| 1 | Web | Minor | Use a frontend framework (React) | 1 | bewong, dlippelt | [link](docs/modules/frontend-framework.md) |
| 2 | Web | Minor | Use a backend framework (FastAPI) | 1 | bewong, spyun | [link](docs/modules/backend-framework.md) |
| 3 | Web | Major | Real-time features using WebSockets | 2 | bewong, jboon, tmitsuya, spyun | [link](docs/modules/websockets.md) |
| 4 | Web | Major | User interaction (chat, profile, friends) | 2 | bewong, spyun | [link](docs/modules/user-interaction.md) |
| 5 | Web | Minor | Use an ORM for the database | 1 | bewong, spyun | [link](docs/modules/orm.md) |
| 6 | Web | Minor | Custom design system (10+ reusable components) | 1 | bewong, dlippelt | [link](docs/modules/design-system.md) |
| 7 | User Management | Major | Standard user management and authentication | 2 | bewong, spyun | [link](docs/modules/standard-user-management.md) |
| 8 | User Management | Minor | Remote authentication with OAuth 2.0 | 1 | bewong, spyun | [link](docs/modules/oauth.md) |
| 9 | User Management | Minor | Two-factor authentication (2FA) | 1 | bewong, spyun | [link](docs/modules/two-factor-auth.md) |
| 10 | Gaming and UX | Major | Remote players | 2 | jboon, tmitsuya | [link](docs/modules/remote-players.md) |
| 11 | Gaming and UX | Minor | Game customization options | 1 | dlippelt, tmitsuya | [link](docs/modules/game-customization.md) |
| 12 | Modules of choice | Major | Cooperative dungeon crawler (complete web-based cooperative game) | 2 | jboon, tmitsuya, dlippelt | [link](docs/modules/custom-cooperative-game.md) |
| | | | **Total** | **17** | | |

> Module 12 is our custom module. The listed "complete web-based game" module requires users to play against each other, while Math Crawler is cooperative.

Its document explains why we chose it, the technical challenges it addresses, the value it adds and why it deserves Major status. Each module's document in `docs/modules/` describes why we chose it, how it was implemented and its technical challenges.

---

## Individual Contributions

Pull request numbers are given as evidence; the module documents describe the work per module.

### bewong

- **Contributions**:
   - Project management: Team coordination, project planning, task prioritization, dependency management and code reviews.
   - Authentication and security: Registration and login (#8, #11), password management (#32), Google account linking (#28, #33), server-side OAuth with PKCE (#93), and two-factor authentication (#50, #56).
   - User management: Friends backend (#18), profiles and avatar upload (#35, #41), presence and real-time friend updates (#76, #80, #88), and permanent account deletion (#112).
   - Frontend/backend integration: Authentication, profiles, friends and lobbies (#25, #62), including refactoring frontend logic and shared application state.
   - Real-time communication: Lobby invitations and notifications (#68, #70, #77), shared WebSocket communication (#79) and single-use authentication tickets (#83).
   - Application stability and security: Session expiration (#101), game-mode restrictions (#103), input validation (#91, #92) and browser history navigation (#115).
   - Infrastructure and quality assurance: Environment configuration, secret management, PostgreSQL testing (#81), frontend tests and frontend CI (#104).

- **Challenges**:
   - Software architecture and separation of concerns. Establishing clear boundaries between the frontend, backend, communication layer and game engine was challenging, particularly with multiple developers working in parallel. I addressed this by centralizing shared logic, defining state ownership and component responsibilities, and separating communication and authentication logic from UI-specific behavior.
   - Adapting to project requirements. Some initial implementations required architectural changes as we clarified the project requirements and technical constraints. Google authentication was refactored from a frontend-driven implementation into a backend-driven OAuth 2.0 authorization code flow with PKCE, while maintaining compatibility with account linking and 2FA. This introduced additional backend complexity but provided clearer responsibility boundaries and greater control over the authentication flow.
   - Security and trust boundaries. Authentication and real-time communication introduced concerns around credential handling, token exposure, authorization and secret protection. I addressed these through backend-controlled authentication, short-lived single-use WebSocket tickets, encrypted TOTP secrets, HMAC-hashed recovery codes and independent backend validation. These decisions required balancing security, usability and implementation complexity.
   - Application state and lifecycle management. Authentication, browser navigation, lobby membership and game sessions have interconnected but distinct lifecycles. Browser history navigation could unintentionally trigger lobby joins or restart games, while account deletion required considering both persistent data and active application state. I addressed these challenges by clarifying state ownership, separating navigation from intentional user actions, and coordinating cleanup across application components.
   - Testing and architectural trade-offs. SQLite-based tests did not adequately represent PostgreSQL behavior, particularly database constraints and concurrent operations. I moved backend testing to PostgreSQL, accepting additional infrastructure overhead for more representative tests, and introduced frontend regression tests. I also evaluated the impact of automatic session renewal on HTTP authentication, WebSocket connections and multiplayer sessions, prioritizing centralized session expiration handling over a larger refactor to reduce integration risk.

### jboon

- **Contributions**:
   - Phaser setup (#1) and player movement (#4).
   - Procedural dungeon generation with a weighted tile randomizer (#14), and its port to Python with a shared seeded generator (#69).
   - Component-based game objects and enemy AI as a finite-state machine (#20), and the game manager scene for levels, spawning and the exit (#30).
   - The authoritative game server: sessions and connection management (#47), the physics world with continuous collision detection and the server game scene (#105), and enemy spawning (#106).

- **Challenges**:
- [To team: jboon to confirm or rewrite. Examples from the pull requests: choosing an authoritative server over a relay; concurrent connects and disconnects, solved with locks; identical maps on client and server with the same Mersenne Twister; the generator creating fewer rooms than requested and doorways that blocked hallways (fixed in #69); enemies having to return to their position after a fight and stop chasing a defeated player; fast movement passing through walls, solved with continuous collision detection.]

### dlippelt

- **Contributions**:
   - Project setup: the first frontend Docker service and Makefile, a card game prototype to test the core mechanic, and the repository restructure.
   - Frontend UI and design system: the landing, login, sign-up, menu, settings, profile, friends, chat, multiplayer and lobby pages (#3, #10, #12, #16, #17, #21, #27), legal pages and the account deletion UI (#98), username-based public profiles (#100), and the palette, mixins, fonts and shared components. Many pages were built against mock data first; spyun and bewong later connected them to the backend.
   - Game UI and React↔Phaser bridge (no dungeon or combat logic): the in-game menu with a game that survives route changes (#26), HP and MP bars, combat buttons, backgrounds, game over screen and turn timer (#42), the centralized event bus (#53), target numbers (#57, #63), and the How to Play manual and level indicator (#75).
   - Local co-op (#67) and game customization (#61, #64, #85).
   - Code review: I regularly reviewed game pull requests alongside José.

- **Challenges**:
   -  [To check: dlippelt to confirm or rewrite]
   -  Race conditions between React and Phaser. React buttons could fire while Phaser was still executing an action, and components could mount before the Phaser objects they depend on existed. I moved all bridge listeners into the combat scene, polled HP and MP every frame and made pending frame callbacks cancellable on unmount.
   -  Keeping the game alive across routes. A list of allowed routes keeps the Phaser instance running in the background, with the menu open and the timer paused.
   -  Shared-camera edge cases in local co-op. When one player died or exited, the other stayed bound to the shared camera and could get stuck; players are now released from it as soon as either one dies or exits.
   -  Turn timer edge cases. Pressing Escape as a turn ended, or switching tabs, could desynchronize the timer, until the focus and visibility handlers moved into the game manager scene.
   -  Aligning two renderers. React overlays are positioned relative to the background image so they line up with Phaser sprites at any window size.

### tmitsuya

- **Contributions**:
   - Combat system: cards, a weighted deck and hand (#5, #9, #19), equation evaluation (#15), turn flow (#23), layout and animations (#44), solvable target numbers with combos (#58) and the selected operators in combat (#65).
   - Online co-op: game session hooks (#71), server-side combat (#78), combat and dungeon scenes synced with the server (#82, #84, #89), reload fixes (#96), game-socket tickets (#97), lobby and game-session sync with resume and host handover (#99), and the connection overlay with automatic reconnection (#102).
   - Documentation: the initial README and its structure (#94).

- **Challenges**:
   - [To team: tmitsuya to confirm or rewrite. Examples from the pull requests: random formulas producing invalid targets such as a division by zero, solved with limited retries and a valid fallback; the game loop drifting behind real time, solved with fixed ticks from accumulated time; actions dropped after a reconnection because sequence numbers were not reset; animations replaying after a reload; races between starting a game and players leaving a lobby.]


### spyun

- **Contributions**:
   - The FastAPI project structure (#2), user endpoints (#24) and friend-gated real-time chat (#22).
   - Lobbies, lobby chat and invitations (#34, #36, #39).
   - Rate limiting (#43, #45, #48), API error codes (#49, #54) and a chat index (#52).
   - Connecting the friends and chat pages to the API (#29, #55).
   - The backend CI (#60), HTTPS through a Caddy reverse proxy (#95), a single make command to start the whole application (#117), and a production mode with make dev for development (#118).

- **Challenges**:
   - Concurrent lobby joins and creates. Two users joining at the same time could both pass the member-count check and leave a lobby with three members, and creates for "Lobby" and "lobby" could both succeed because the database's unique check is case-sensitive. I fixed the join race by locking the lobby row with SELECT … FOR UPDATE before checking and inserting, so concurrent joins now run one at a time (#34).
   - Rate limiter growth and races. The first invite limiter kept an unsorted list of timestamps per key, which grew without bound and was not safe under concurrent requests. I replaced it with an O(1) fixed-window counter per key and fixed two races found in review (#43, #45, #48).
   - Authenticating WebSockets. Browsers cannot set custom headers on the WebSocket handshake, so the chat socket first took the token as a query parameter, sharing its lookup with HTTP authentication (#22). bewong later replaced this with single-use tickets.
   - Keeping client addresses behind the proxy. Behind Caddy, every request comes from the proxy's address, which would merge all users into one rate-limit bucket. The backend now trusts forwarded headers, which is only safe because Caddy is the only service with a published port (#95).

---

## Resources

### References
1. [React documentation] ([https://react.dev](https://www.google.com/url?q=https://react.dev&sa=D&source=docs&ust=1796926741907489&usg=AOvVaw1rB_TLkPHLXuL5ySUMDE-_)) : Contexts, hooks and frontend state management.
2. [React Router documentation] ([https://reactrouter.com](https://www.google.com/url?q=https://reactrouter.com&sa=D&source=docs&ust=1796926741907558&usg=AOvVaw3nS7YesnW3jgcIENeHrSBy)):  Navigation and protected routes.
3. [FastAPI documentation] ([https://fastapi.tiangolo.com](https://www.google.com/url?q=https://fastapi.tiangolo.com&sa=D&source=docs&ust=1796926741907587&usg=AOvVaw2ZJgrE3taPlvRUULfNPD_D)): API development, security and authentication.
4. [SQLAlchemy documentation] ([https://docs.sqlalchemy.org](https://www.google.com/url?q=https://docs.sqlalchemy.org&sa=D&source=docs&ust=1796926741907609&usg=AOvVaw2IQf42XdHUuT1a-HRLGUiN)):  ORM and database interactions.
5. [Google OAuth 2.0 documentation] ([https://developers.google.com/identity/protocols/oauth2](https://www.google.com/url?q=https://developers.google.com/identity/protocols/oauth2&sa=D&source=docs&ust=1796926741907632&usg=AOvVaw2KkYf-uvKdMVt747xFTzZe)):   Google redirect authentication.
6. [RFC 6238 - TOTP] ([https://datatracker.ietf.org/doc/html/rfc6238](https://www.google.com/url?q=https://datatracker.ietf.org/doc/html/rfc6238&sa=D&source=docs&ust=1796926741907654&usg=AOvVaw1BbzZs4_KkuRU3LXsqpmIR)):  Time-based one-time passwords.
7. [OWASP Cheat sheet Series] ([https://cheatsheetseries.owasp.org](https://www.google.com/url?q=https://cheatsheetseries.owasp.org&sa=D&source=docs&ust=1796926741907676&usg=AOvVaw2yKkH3JxP-p33GGmekAot7)): Authentication and application security.
8. [Docker documentation] ([https://docs.docker.com](https://www.google.com/url?q=https://docs.docker.com&sa=D&source=docs&ust=1796926741907693&usg=AOvVaw3BWJNp-ByFjPcsz7DhOi41)): Containerization and deployment.
9. [MDN Web Docs] ([https://developer.mozilla.org](https://www.google.com/url?q=https://developer.mozilla.org&sa=D&source=docs&ust=1796926741907710&usg=AOvVaw10vYpSyUODaOjVC2s15Ql3)): HTTP, WebSockets, browser behavior and web security.
10. [pytest documentation] ([https://docs.pytest.org](https://www.google.com/url?q=https://docs.pytest.org&sa=D&source=docs&ust=1796926741907730&usg=AOvVaw0hrcJ7KwATzB3Wl7WovYOt)): Backend testing.
11. [Vitest documentation] ([https://vitest.dev](https://www.google.com/url?q=https://vitest.dev&sa=D&source=docs&ust=1796926741907747&usg=AOvVaw3XQSM20z1PSkq5EoY-CwvV)): Frontend testing.caddy
12. [Caddy documentation] ([https://caddyserver.com/docs/](https://www.google.com/url?q=https://caddyserver.com/docs/&sa=D&source=docs&ust=1796926741907767&usg=AOvVaw3aCi_YX_5ZYiVr9_1PO0VX)):  HTTPS and web security.

### Use of AI

- **bewong**: AI tool was used as development and learning assistants throughout the project. It supported architectural discussions, understanding unfamiliar technologies,  exploring implementation alternatives  and helping identify potential edge cases

- **jboon**: xxx

- **dlippelt**: xxx

- **tmitsuya**: xxx

- **spyun**: For the backend and infrastructure, I used AI tools to learn new technologies, compare approaches and double-check my code for edge cases. I reviewed and tested everything myself before committing.

---

## Known Limitations

1. **Browser and devices:** Google Chrome on desktop is the supported setup. Firefox and Safari were tested during development but not fully verified. A keyboard is required.
2. **Session:** Access tokens expire 180 minutes, and automatic session renewal is not implemented. Users must authenticate again when their session expires. The frontend handles session invalidation centrally. Existing WebSocket connections are authenticated at connection time but are not independently revalidated against token expiration throughout their lifetime.
3. **Online co-op:** two players per game. Sessions are kept in memory, so restarting the backend ends running games. After five failed reconnection attempts the client offers a way back to the lobby
4. **Refresh during a game:** refreshing during a single-player or local co-op game starts a new game, because that state only lives in the browser. An online co-op game reconnects to the running session.
5. **HTTPS:** the certificate comes from Caddy's local CA and must be trusted manually.
6. **Game length:** the dungeon currently has two levels.

---

## License and Credits

- Math Crawler was developed by bewong, jboon, dlippelt, tmitsuya and spyun as part of the 42 curriculum.
- Fonts: m6x11 by Daniel Linssen (itch.io) and Crimson Pro (Google Fonts).

