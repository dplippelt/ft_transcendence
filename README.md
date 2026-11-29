*This project has been created as part of the 42 curriculum by bewong, jboon, dlippelt, tmitsuya.*

# Math Cra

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
section that clearly presents the project, including its goal and a brief overview
should also contain a clear name for the project and its key features.

### Goal

[To team: 2–3 sentences on what the project is and why it was built. ft_transcendence is the final project of the 42 common core: a full-stack web application built as a team, centred on a real-time game.]

### Overview

[To team: short overview of the game and the platform around it. Suggested points:]

- **The game**: a dungeon crawler made with Phaser. Players explore a procedurally generated dungeon (seeded, so every player sees the same map) and fight enemies in turn-based card combats: each turn the player gets a hand of number and operator cards and must build a formula that hits one of the target numbers. Longer formulas (more operators) deal more damage.
- **Game modes**: single player, local co-op (two players on one keyboard) and online co-op (two players over the network, server-authoritative).
- **The platform**: user accounts (password, Google sign-in, guest), two-factor authentication, profiles and avatars, friends with online status, direct chat, lobbies with chat and invitations, scores and leaderboard. [To team: confirm / adjust]

### Key Features

- [To team: 5–8 bullet points, the most important user-facing features. Keep it short; the full list is in [Features List](#features-list).]

---

## Instructions
section containing any relevant information about compilation, installation, and/or execution.
should mention all the needed prerequisites (software, tools, versions, configuration like .env setup, etc.), and step-by-step instructions to run the project.

### Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Docker Engine | [To team: tested version] | All services run in containers. |
| Docker Compose | v2 (`docker compose`) | Used by the Makefile. |
| GNU Make | any | Entry point for all commands. |
| Python 3 | any 3.x on the host | Used by `scripts/env.sh` to generate secrets on first setup. |
| `sudo` | — | Only for `make fclean` (removes the data folder under `$HOME/ft_transcendence`). |

The containers use Node.js 22 (frontend), Python 3.13 (backend) and PostgreSQL 16 (database); nothing else needs to be installed on the host.

### Configuration (`.env` files)

Configuration is split into two files at the repository root:

- **`.env`** (committed, non-secret): container names, frontend port (`FE_PORT=5173`), database name and user, and the public Google OAuth client ID.
- **`.env.secrets`** (not committed): database password, JWT secret and 2FA keys.

You do not need to create `.env.secrets` by hand: on the first `make` command, `scripts/env.sh` creates it from `.env.secrets.example` and generates random values for:

- `POSTGRES_PASSWORD` (and `DATABASE_URL`)
- `SECRET_KEY`
- `TWO_FACTOR_ENCRYPTION_KEY`
- `TWO_FACTOR_RECOVERY_HMAC_KEY`

**Google sign-in (optional)**: set `GOOGLE_CLIENT_ID` in `.env` [To team: where the frontend reads its own client ID (`services/frontend/app/.env`) and how to get one].

### Run the project

1. Clone the repository.

   ```bash
   git clone [To team: repository URL]
   ```

   ```bash
   cd ft_transcendence
   ```

2. Build the images (also creates `.env.secrets` on the first run).

   ```bash
   make setup
   ```

3. Start the containers.

   ```bash
   make up
   ```

4. Open the application.

   - Frontend: http://localhost:5173
   - Backend API: http://localhost:8000 (interactive API docs at http://localhost:8000/docs)

   [To team: update if HTTPS / a reverse proxy is added.]

5. Stop the containers.

   ```bash
   make down
   ```

### Other useful commands

| Command | Description |
|---|---|
| `make re` | Rebuild, run the checks and start again. |
| `make check` | Build the frontend (type check) and lint the backend. |
| `make test` | Run the backend test suite (pytest). |
| `make test-frontend` | Run the frontend tests (Vitest). |
| `make lint-backend` | Run Ruff on the backend. |
| `make reset-db` | Delete the database volume and start again with an empty database. |
| `make fclean` | Remove containers, volumes, local data and `node_modules`. |

### How to play

[To team: controls (movement keys for player 1 / player 2, how to select cards, attack, redraw), how to start each game mode, and how to start an online game from a lobby.]

---

## Team Information
For each team member mentioned at the top of the README.md, you must provide:
◦ Assigned role(s): PO, PM, Tech Lead, Developers, etc.
◦ Brief description of their responsibilities.

| Member | Login | Role(s) | Responsibilities |
|---|---|---|---|
| [To member 1: name] | [login] | [e.g. Product Owner, Developer] | [To member 1: 1–2 sentences] |
| [To member 2: name] | [login] | [e.g. Project Manager, Developer] | [To member 2] |
| [To member 3: name] | [login] | [e.g. Tech Lead, Developer] | [To member 3] |
| [To member 4: name] | [login] | [e.g. Developer] | [To member 4] |
| [To member 5: name] | [login] | [e.g. Developer] | [To member 5] |

---

## Project Management
◦ How the team organized the work (task distribution, meetings, etc.).
◦ Tools used for project management (GitHub Issues, Trello, etc.).
◦ Communication channels used (Discord, Slack, etc.).

### Work organization

[To PM: how work was split (by feature area? frontend / backend / game?), how tasks were assigned, meeting rhythm (e.g. weekly sync), how decisions were made.]

### Workflow

[To team: confirm / adjust]

- Each task has a ticket (`FT-<number>`) and its own branch (`<login>/ft-<number>-<short-description>`).
- Changes reach `master` only through pull requests with at least one review.
- GitHub Actions runs the backend CI (Ruff and pytest) on pull requests.
- Large features are split into stacked pull requests so that each one stays reviewable.

### Tools

- [To PM: ticket tracker (the `FT-xxx` ticket IDs come from: Jira? Linear? GitHub Issues?)]
- GitHub (repository, pull requests, code review, Actions)
- [To PM: any others: Figma, Notion, etc.]

### Communication

- [To PM: Discord / Slack / other, and what each channel was used for.]

---

## Technical Stack
◦ Frontend technologies and frameworks used.
◦ Backend technologies and frameworks used.
◦ Database system and why it was chosen.
◦ Any other significant technologies or libraries.
◦ Justification for major technical choices.

### Frontend

- **React 19** with **TypeScript** and **Vite**: UI pages (menus, auth, profile, friends, lobbies, chat, settings).
- **React Router 7**: client-side routing.
- **Phaser 4**: the game itself (dungeon, movement, combat scenes). Phaser and React communicate through an event bus.
- **Sass (SCSS modules)**: styling.
- **Vitest** + happy-dom: frontend tests.
- Other libraries: `@react-oauth/google` (Google sign-in), `react-qr-code` (2FA setup), `lucide-react` (icons), `mersenne-twister` (seeded random numbers for reproducible dungeons).

### Backend

- **Python 3.13** with **FastAPI**: REST API and WebSockets.
- **SQLAlchemy 2** (ORM) with **psycopg 3**.
- **Pydantic** / pydantic-settings: request / response validation and configuration.
- **PyJWT**: access tokens. **pwdlib (Argon2)**: password hashing. **pyotp**: TOTP two-factor authentication. **cryptography**: encryption of 2FA secrets. **google-auth**: Google sign-in verification.
- **pytest**, **Ruff**, **vulture**: tests, linting and dead-code detection.

### Database

- **PostgreSQL 16**.
- [To team: why it was chosen, e.g. relational data with many relationships (users, friendships, lobbies, messages), constraints and unique indexes to enforce rules in the database itself (one lobby per user, unique friend pairs), mature and well supported by SQLAlchemy.]

### Infrastructure

- **Docker** and **Docker Compose**: one container each for the frontend, backend and database.
- **GNU Make** and shell scripts (`scripts/`): setup, secret generation, migrations and tests.
- **GitHub Actions**: backend CI.

### Justification of major technical choices

[To team / Tech Lead: why each major choice was made. Suggested points:]

- **React + Phaser**: [To team]
- **FastAPI**: [To team, e.g. async support for WebSockets and the game loop in the same process, automatic validation and API docs.]
- **Server-authoritative multiplayer**: in online co-op, the game state and the combat logic run on the backend at a fixed 20 Hz tick, and clients only send their inputs and render the snapshots they receive. This prevents cheating (the client cannot decide the result of an attack) and keeps both players in sync.
- **Seeded procedural generation**: the dungeon is generated from a seed, so the server only has to send the seed instead of the whole map.

---

## Database Schema
◦ Visual representation or description of the database structure.
◦ Tables/collections and their relationships.
◦ Key fields and data types.

[To team: add a diagram (e.g. Mermaid below, or an image exported from dbdiagram.io) and check it against the latest models in `services/backend/app/models/`.]

```mermaid
erDiagram
    users ||--o{ auth_accounts : "signs in with"
    users ||--o{ two_factor_recovery_codes : has
    users ||--o{ friend_requests : "sends / receives"
    users ||--o{ friendships : "is part of"
    users ||--o{ chat_messages : "sends / receives"
    users ||--o{ scores : achieves
    dungeons ||--o{ scores : "is scored on"
    users ||--o| lobby_members : "is member (max 1 lobby)"
    lobbies ||--o{ lobby_members : has
    lobbies ||--o{ lobby_messages : has
    users ||--o{ lobby_messages : sends
    lobbies ||--o{ lobby_invitations : has
    users ||--o{ lobby_invitations : "invites / is invited"
    users ||--o{ websocket_tickets : has
```

| Table | Purpose | Key fields |
|---|---|---|
| `users` | Player accounts | `id` (int, PK), `username` (str, unique), `display_name`, `avatar_url`, `is_guest` (bool), `is_active` (bool), `two_factor_enabled` (bool), `two_factor_secret` (encrypted str), `created_at` |
| `auth_accounts` | Sign-in methods of a user (password or Google) | `user_id` (FK → users), `provider` (str), `provider_account_id` (str), `email`, `email_verified`, `password_hash` |
| `two_factor_recovery_codes` | One-time 2FA recovery codes | `user_id` (FK), `code_hash` (str), `created_at` |
| `friend_requests` | Pending / answered friend requests | `requester_id`, `recipient_id`, `pair_user_a_id`, `pair_user_b_id` (FKs), `status` (str), `created_at`, `responded_at` |
| `friendships` | Accepted friendships (one row per pair) | `user_a_id`, `user_b_id` (FKs, unique pair), `created_at` |
| `chat_messages` | Direct messages | `sender_id`, `receiver_id` (FKs), `content` (str), `created_at`, `read_at` |
| `lobbies` | Multiplayer lobbies | `id`, `name` (str, case-insensitive unique), `created_at` |
| `lobby_members` | Users in a lobby | `lobby_id`, `user_id` (FKs; a user is in at most one lobby), `role` (host / member), `joined_at` |
| `lobby_messages` | Lobby chat | `lobby_id`, `sender_id` (FKs), `content`, `created_at` |
| `lobby_invitations` | Invitations to a lobby | `id` (str, PK), `lobby_id`, `inviter_id`, `recipient_id` (FKs), `expires_at`, `used_at` |
| `dungeons` | Dungeon definitions | `id`, `name`, `description`, `difficulty` (int) |
| `scores` | Score of a user on a dungeon | `user_id`, `dungeon_id` (FKs), `value` (int), `created_at` |
| `websocket_tickets` | Single-use tickets to open the shared WebSocket | `ticket_hash` (str, PK), `user_id` (FK), `expires_at` |

All foreign keys to `users` use `ON DELETE CASCADE`. Game sessions (online co-op) are kept in the backend's memory and are not stored in the database.

---

## Features List
◦ Complete list of implemented features.
◦ Which team member(s) worked on each feature.
◦ Brief description of each feature’s functionality.

[To team: complete the list, and fill in the members for each feature.]

| Feature | Description | Member(s) |
|---|---|---|
| Sign up / log in | Account creation and login with username and password (Argon2 hashing, JWT). | [To team] |
| Google sign-in | Log in with a Google account (OAuth). | [To team] |
| Guest accounts | Play without registering. | [To team] |
| Two-factor authentication | TOTP 2FA with QR code setup and recovery codes. | [To team] |
| User profile | Display name, avatar upload, profile of other users. | [To team] |
| Friends | Friend requests, friend list, online status. | [To team] |
| Direct chat | Real-time messages between users over the shared WebSocket. | [To team] |
| Lobbies | Create / join / leave lobbies, lobby chat, invite friends, host starts the game. | [To team] |
| Shared WebSocket | One authenticated connection (single-use tickets) for chat and notifications, with automatic reconnection. | [To team] |
| Procedural dungeon | Seeded dungeon generation (rooms, corridors, entry / exit). | [To team] |
| Single player game | Explore the dungeon and fight enemies. | [To team] |
| Local co-op | Two players on one keyboard. | [To team] |
| Card combat | Turn-based combat: build a formula from number and operator cards to hit a target number. | [To team] |
| Operator settings | Choose which operators (+, −, ×, ÷, mod) appear in the cards. | [To team] |
| Online co-op | Two players in the same dungeon over the network, with combats and game state computed on the server. | [To team] |
| Scores and leaderboard | [To team: describe] | [To team] |
| [To team: other features] | | |

---

## Modules
◦ List of all chosen modules (Major and Minor).
◦ Point calculation (Major = 2pts, Minor = 1pt).
◦ Justification for each module choice, especially for custom "Modules of choice".
◦ How each module was implemented.
◦ Which team member(s) worked on each module.

[To team: check every module name against the current subject, and fill in the table. The points must add up to the required minimum.]

| # | Module | Type | Points | Member(s) |
|---|---|---|---|---|
| 1 | [To team: e.g. Use a framework for the backend (FastAPI)] | Major / Minor | | |
| 2 | [To team: e.g. Use a framework for the frontend (React)] | | | |
| 3 | [To team: e.g. Use a database (PostgreSQL)] | | | |
| 4 | [To team: e.g. Standard user management] | | | |
| 5 | [To team: e.g. Remote authentication (Google OAuth)] | | | |
| 6 | [To team: e.g. Two-factor authentication + JWT] | | | |
| 7 | [To team: e.g. Remote players / online multiplayer] | | | |
| 8 | [To team: e.g. Live chat] | | | |
| 9 | [To team: e.g. Server-side game logic / API] | | | |
| 10 | [To team: Module(s) of choice] | | | |
| | **Total** | | **[To team]** | |

For each module:

### [Module name]

- **Why we chose it**: [To team]
- **How it was implemented**: [To team: main components / files, key design decisions]
- **Member(s)**: [To team]

[To team: for any "Module of choice", explain in more detail why it is a meaningful module and what makes it substantial.]

---

## Individual Contributions
◦ Detailed breakdown of what each team member contributed.
◦ Specific features, modules, or components implemented by each person.
◦ Any challenges faced and how they were overcome.

[To each member: a detailed breakdown of your work: features, modules and components you implemented, and the challenges you faced and how you solved them. Be specific and honest; link to the main pull requests if useful.]

### [To member 1: name]

- **Contributions**: [To member 1]
- **Challenges**: [To member 1]

### [To member 2: name]

- **Contributions**: [To member 2]
- **Challenges**: [To member 2]

### [To member 3: name]

- **Contributions**: [To member 3]
- **Challenges**: [To member 3]

### [To member 4: name]

- **Contributions**: [To member 4]
- **Challenges**: [To member 4]

### [To member 5: name]

- **Contributions**: [To member 5]
- **Challenges**: [To member 5]

---

## Resources
section listing classic references related to the topic (documentation, articles, tutorials, etc.), as well as a description of how AI was used — specifying for which tasks and which parts of the project.

### References

[To team: add the references you actually used. Suggested starting list:]

- React: https://react.dev/
- React Router: https://reactrouter.com/
- Vite: https://vite.dev/
- Phaser: https://docs.phaser.io/
- FastAPI (including WebSockets): https://fastapi.tiangolo.com/
- SQLAlchemy: https://docs.sqlalchemy.org/
- PostgreSQL: https://www.postgresql.org/docs/
- Docker Compose: https://docs.docker.com/compose/
- RFC 6238, TOTP (two-factor authentication): https://datatracker.ietf.org/doc/html/rfc6238
- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- Gabriel Gambetta, *Fast-Paced Multiplayer* (client-server game architecture, prediction, interpolation): https://www.gabrielgambetta.com/client-server-game-architecture.html
- Glenn Fiedler, *Fix Your Timestep!* (fixed-step game loop): https://gafferongames.com/post/fix_your_timestep/
- Colyseus documentation (client-side interpolation): https://docs.colyseus.io/
- [To team: dungeon generation references, tutorials, art / asset sources]

### Use of AI

[To each member: describe how you used AI tools, for which tasks and which parts of the project. Be honest and specific.]

- **[To member: name]**: [To member]
- **Takato Mitsuya** [To Takato: review and adjust]: used Claude (Claude Code) as an assistant for the online co-op game:
  - design discussions (server-authoritative architecture, fixed-tick game loop, snapshot / event synchronization, interpolation);
  - code proposals that were then reviewed, rewritten and integrated by hand (backend combat logic, multiplayer scenes and synchronization on the frontend);
  - code review of pushed branches, debugging help, and English writing for pull request descriptions, commit messages and this README.

  All AI-assisted code was read, tested and often restructured before being committed.

---

## Known Limitations

[To team: keep this list up to date before the evaluation.]

- Online co-op is still in progress: [To team: e.g. real movement and collisions on the server, client-side prediction, disconnect / reconnect handling, operator settings from the lobby].
- The game WebSocket does not use the ticket authentication of the shared WebSocket yet. [To team: remove when fixed]
- [To team: others]

---

## License and Credits

- [To team: license (e.g. MIT), or "for educational purposes only"]
- [To team: credits for art, tilesets, fonts, sounds and any third-party assets, with their licenses]
