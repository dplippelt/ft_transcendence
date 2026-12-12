*This project has been created as part of the 42 curriculum by bewong, jboon, dlippelt, tmitsuya, spyun.*

# Math Crawler
[To team: please check below]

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
>["Section that clearly presents the project, including its goal and a brief overview. This should also contain a clear name for the project and its key features."]

[To team: please check below]

**Math Crawler** is a dungeon crawler in which players use mathematical equations to fight monsters and progress through a series of dungeon levels.

### Key Features

- Explore dungeons and encounter monsters along the way.
- Build equations using number and operator cards to reach target numbers and deal damage.
- Defeat all monsters on a level to unlock the exit and progress to the next level.
- Play alone, cooperate locally or team up with a friend online.
- Create an account and sign in using a username and password or a Google account, with optional two-factor authentication (2FA).
- Interact with other users through profiles, friendships, chat, multiplayer lobbies and invitations.

### Target Audience
- Ages 13+ who enjoy dungeon crawlers and light strategy.
- Players interested in practicing arithmetic through fast, repeatable challenges.

### Platform
The game is fully web-based and playable on the following platform.
- Google Chrome (latest stable) on desktop

---

## Instructions
>[Subject: Section containing any relevant information about compilation, installation, and/or execution. should mention all the needed prerequisites (software, tools, versions, configuration like .env setup, etc.), and step-by-step instructions to run the project.]

### Prerequisites
[To team: please check below]

| Tool | Version | Notes |
|---|---|---|
| Docker Engine | [version] | All services run in containers. |
| Docker Compose | [version] | Used by the Makefile. |
| GNU Make | any | Entry point for all commands. |
| Python 3 | any 3.x on the host | Used by `scripts/env.sh` to generate secrets on first setup. |
| `sudo` | — | Only for `make fclean` (removes the data folder under `$HOME/ft_transcendence`). |

The application services run inside Docker containers using Node.js 22 (frontend), Python 3.13 (backend), PostgreSQL 16 (database) and Caddy (HTTPS reverse proxy).

Node.js, PostgreSQL and Caddy do not need to be installed separately on the host machine.

### Configuration (`.env` files)
Application configuration is separated from sensitive credentials into two files at the repository root:

- **`.env`** (committed): non-sensitive application settings, service configuration, database name and user, public Google OAuth client ID, and public application origin.
- **`.env.secrets`** (not committed): sensitive credentials and cryptographic keys.
- **`.env.secrets.example`**: a template for the secret configuration.

During initial setup, `scripts/env.sh` creates `.env.secrets` if it does not already exist and generates the required secrets, including:

- `POSTGRES_PASSWORD`
- `DATABASE_URL`
- `SECRET_KEY`
- `TWO_FACTOR_ENCRYPTION_KEY`
- `TWO_FACTOR_RECOVERY_HMAC_KEY`

Existing secrets are preserved between application restarts. The `.env.secrets` file must not be committed to version control.

#### HTTPS configuration

The application is served over HTTPS through a Caddy reverse proxy. By default, the following configuration is used:

| Variable | Default value |
|---|---|
| `HTTPS_PORT` | `8443` |
| `PUBLIC_ORIGIN` | `https://localhost:8443` |

`FRONTEND_ORIGIN` and `GOOGLE_REDIRECT_URI` are derived from `PUBLIC_ORIGIN`, ensuring consistent configuration across application services.

Caddy is the only service that publishes a port to the host. The frontend, backend and database communicate through the internal Docker network.

Caddy uses its internal Certificate Authority (CA) to issue a local TLS certificate. The CA is persisted in a Docker volume to remain consistent across container recreation.

#### Google authentication (optional)

Google sign-in uses a redirect-based OAuth 2.0 flow. To configure it for a local deployment:

1. Configure an OAuth web application client in the [Google Cloud Console]([https://console.cloud.google.com/](https://www.google.com/url?q=https://console.cloud.google.com/&sa=D&source=docs&ust=1796926741927037&usg=AOvVaw3BOSZsbFCKONn-3V4DIUiG)).
2. Set `GOOGLE_CLIENT_ID` in the application configuration.
3. Configure the OAuth client secret in `.env.secrets` if required by the backend flow.
4. Register the application's exact redirect URI in the Google Cloud Console. It must match the configured callback URL, including its scheme, host, port and path.

The OAuth client ID is public; the client secret must never be exposed in frontend code or committed to the repository.


### Run the project
1. **Clone the repository.**

   ```bash
   git clone https://github.com/dplippelt/ft_transcendence.git
   cd ft_transcendence
   ```

2. **Initialize the environment and build the Docker images.**

   ```bash
   make setup
   ```

   This initializes the environment, generates the required secrets if they do not already exist, prepares the local data directory and builds the Docker images.

3. **Configure Google authentication (optional).**

   Follow the Google authentication configuration instructions above if Google sign-in is required.

4. **Apply database migrations (existing installations only).**

   When upgrading an existing local database, stop the application and apply pending migrations:

   ```bash
   make stop
   make migrate-db
   ```

   **Warning:** Some migrations include destructive changes, such as removing legacy tables and duplicate lobby memberships. Back up important data before applying migrations.

5. **Start the application.**

   ```bash
   make up
   ```

6. **Export and install the local CA certificate.**

   ```bash
   make cert
   ```

   The command exports Caddy's local CA certificate as `caddy-root.crt` in the repository root.

   Since the application uses a locally issued TLS certificate, the CA certificate must be manually imported into the operating system's or browser's trusted root certificate store:
   - Open the certificate management settings of your operating system or browser.
   - Import `caddy-root.crt` as a trusted root Certificate Authority.
   - Enable trust for website authentication if prompted.
   - Restart the browser if necessary.
   
   Only trust the CA certificate generated by your own local deployment.
   This is normally a one-time configuration step. Caddy's CA is persisted in a Docker volume and reused across container recreation. If the CA volume is removed, a new certificate must be exported and trusted.

7. **Open the application.**
   - Application: https://localhost:8443
   - Interactive API documentation: https://localhost:8443/api/docs

   Caddy provides a single HTTPS origin for the frontend, backend API, WebSocket connections and uploaded files. The frontend, backend and database ports are not directly exposed to the host.

8. **Stop the application.**
   ```bash
   make down
   ```
   Persistent data is preserved when the containers are removed. To start the application again, run `make up`.

### Other useful commands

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
>[Subject says: For each team member mentioned at the top of the README.md, you must provide: Assigned role(s): PO, PM, Tech Lead, Developers, etc. Brief description of their responsibilities.]

[To team: now we have to decide who is on which role. Here's my initial idea below. please check each responsibilities and modify them properly]

| Member | Login | Role(s) | Responsibilities |
|---|---|---|---|
| Bell Wong | bewong | Project Manager, Full-stack Developer | Team coordination, project planning, HTTP and API integration, authentication, testing, security and application state coordination |
| José Boon | jboon | Product Owner, Developer | Making decisions on product features, designing the dungeon system |
| Dominique Lippelt | dlippelt | Tech Lead, Developer | Making the design system, ensuring code quality, and reviewing critical code changes |
| Takato Mitsuya | tmitsuya | Developer | Designing and developing the combat system, synchronization with the server in online co-op |
| Seungah Pyun | spyun | Developer | Developing basic endpoints and database schemas |

---

## Project Management
>[Subject says: How the team organized the work (task distribution, meetings, etc.). Tools used for project management (GitHub Issues, Trello, etc.). Communication channels used (Discord, Slack, etc.).]

[To team: please check below]

### Work organization

- **Product requirements first.** Before implementation, the team discussed the product concept and created a Product Requirements Document (PRD) covering the game, its features and the selected modules. This served as a shared reference throughout development.

- **Division by layer.** Responsibilities were divided into technical areas, each with a lead and supporting members:

  | Layer | Part | Lead | Support |
  |---|---|---|---|
  | Frontend UI | Pages, menus, user interface | dlippelt | bewong |
  | Game and rendering | Dungeon (exploration, map generation) | jboon | tmitsuya |
  | | Combat (card selection, attacks, turn switching, animations)| tmitsuya | jboon |
  | Communication | HTTP and API integration | bewong | spyun |
  | | Real-time communication (WebSockets) | tmitsuya | bewong |
  | Backend | API and database access | spyun | bewong |
  | | Game server: Dungeon | jboon | tmitsuya |
  | | Game server: Combat | tmitsuya | jboon |
  | | User management | bewong | spyun |
  | | Infrastructure: Docker, env config and deployment | bewong | dlippelt, spyun |

- **Sub-teams.** Each feature was handled by a sub-team of at least two members: the lead of that part, and the others who supported the work and reviewed the code. As a result, every piece of code was reviewed and discussed in detail by someone who knew the context.

- **Task management.** The features defined in the PRD were turned into Linear tickets, so the whole team could follow the progress of the project in one place. When a lead found that their part needed a new feature or change, they created the ticket themselves. Each ticket was implemented on its own branch and merged through a GitHub pull request after code review.

- **Weekly meeting.** Once a week, the whole team met to share progress: each member reported on their work in turn, so that everyone kept an overview of the whole project. Sub-teams also met on their own whenever they needed to discuss their feature in more detail.

- **Design changes.** When something had to change from the initial design, it was discussed and decided together at the weekly meeting.

### Tools

- **Google Docs** for writing and sharing the PRD.
- **Google Meet** for weekly team meetings and technical discussions.
- **Linear** for task management.
- **Git and GitHub** for version control and repository hosting.
- **GitHub pull requests** for code review and merging.
- **GitHub Actions for Continuous Integration (CI)** for automating code validation and testing to help detect issues before integration.
### Communication

- **Slack** for day-to-day communication.

---

## Technical Stack
>[Frontend technologies and frameworks used. Backend technologies and frameworks used. Database system and why it was chosen. Any other significant technologies or libraries. Justification for major technical choices.]

### Frontend
[To dlippelt / jboon: check these and add anything else]
- **TypeScript** across the whole frontend (React and Phaser), bundled with **Vite**.
- **React**: all UI outside the game canvas (menus, auth, profile, friends, lobbies, chat, settings, legal pages, manual) and the in-game overlays on top of the Phaser canvas (game HUD, combat buttons).
- **React Router**: client-side routing.
- **Phaser 4**: the game itself (dungeon, movement, combat scenes). Phaser and React communicate through an event bus.

### Backend
[To spyun: check these and add anything else]
- **FastAPI**: REST API and WebSockets.
- **SQLAlchemy** (ORM).
- **FastAPI**: REST API and WebSocket communication.
- **SQLAlchemy**: Object-relational mapping (ORM) and database access.
- **Psycopg**: PostgreSQL database driver.
- **Pydantic** / pydantic-settings: data validation, request and response schemas, and application configuration.

### Database
[To spyun: describe why it was chosen]
- **PostgreSQL 16**.

### Infrastructure

- **Docker and Docker Compose**: containerized application services, including the frontend, backend and database.
- **Caddy**: reverse proxy providing the HTTPS entry point and routing requests to application services.
- **GNU Make and shell scripts (`scripts/`)**: centralized commands for setup, secret generation, migrations, tests and cleanup.
### Authentication and Security

- **PyJWT**: JWT generation and validation for authentication.
- **pwdlib (Argon2)**: secure password hashing and verification.
- **google-auth**: Google authentication and identity token verification.
- **PyOTP**: time-based one-time passwords (TOTP) for two-factor authentication.
- **cryptography**: encryption and cryptographic operations.
- **Caddy**: HTTPS, TLS certificate management and reverse proxy routing.

### Development and Quality Assurance

- **GitHub Actions**: Continuous Integration (CI) for automated project validation.
- **pytest**: backend testing.
- **HTTPX**: HTTP client for API testing.
- **Vitest**: frontend testing.
- **Ruff**: Python linting and code quality checks.
- **Vulture**: optional static analysis for detecting potentially unused Python code.
### Justification of major technical choices

[To team: why each major choice was made]
| Technology | Rationale |
|---|---|
| React and TypeScript | Support reusable UI components, structured application state and type safety across a growing frontend. |
| Phaser | Provides a dedicated 2D game framework, allowing game rendering and gameplay logic to be separated from the web interface. |
| FastAPI and Pydantic | Provide a structured API, request validation, WebSocket support and automatically generated API documentation. |
| PostgreSQL and SQLAlchemy | Relational constraints and transactions suit user accounts and related application data; an ORM provides a consistent way to interact with the database. |
| REST and WebSockets | REST is suitable for request-response operations, while WebSockets support real-time interactions without repeated polling. |
| JWT, OAuth 2.0 and 2FA | Provide token-based authentication, an alternative sign-in method and an additional layer of account protection. |
| Docker and Docker Compose | Provide a reproducible environment, isolate services and simplify dependency management. |
| Caddy and HTTPS | Provide a centralized HTTPS entry point and reverse proxy, reducing the need to configure public-facing connections independently for each service. |
| GNU Make | Provides a consistent interface for common development, deployment and testing operations. |
---

## Database Schema
>[Visual representation or description of the database structure. Tables/collections and their relationships.Key fields and data types.]

[To spyun: please describe it]

---

## Features List
>[Subject says: Complete list of implemented features. Which team member(s) worked on each feature.Brief description of each feature’s functionality.]

[To team: complete the list, and fill in the members for each feature.]


| Feature | Description | Member(s) |
|---|---|---|
| Web interface | Menus, navigation and shared application components. | dlippelt, bewong |
| Dungeon exploration | Explore maps and progress through dungeon levels. | jboon, tmitsuya |
| Card-based combat | Build mathematical equations to attack monsters and manage combat turns. | tmitsuya, jboon |
| Single-player mode | Explore and complete dungeons independently. | jboon, tmitsuya |
| Local co-op | Play cooperatively on the same device. | jboon, tmitsuya |
| Online co-op | Play with another user through a networked game session. | jboon, tmitsuya |
| Real-time communication | Exchange real-time updates between the frontend and backend using WebSockets. | tmitsuya, jboon, bewong |
| Standard authentication | Register and sign in with a username and password. | bewong, spyun |
| Google authentication | Sign in using a Google account through an OAuth redirect flow. | bewong, spyun |
| Two-factor authentication | Protect accounts through TOTP verification and recovery codes. | bewong, spyun |
| User profile | View and manage personal account information. | bewong, spyun |
| Friends management | Manage friendships and interact with other users. | bewong, spyun |
| Chat | Communicate with other users. | bewong, spyun |
| Multiplayer lobbies and invitations | Organize online cooperative games and join other players. | bewong, spyun |
| Game customization | Configure supported game settings. | dlippelt, tmitsuya |
| HTTPS | Access the application through Caddy's HTTPS entry point. | bewong, spyun |


---

## Modules
>[Subject says: List of all chosen modules (Major and Minor). Point calculation (Major = 2pts, Minor = 1pt). Justification for each module choice, especially for custom "Modules of choice". How each module was implemented. Which team member(s) worked on each module.]

[To team: The members are just inferred so check and modify them if it's wrong. Create a docs/modules/*.md file for each module to explain in more detail: **Why we chose it**, and **How it was implemented** (main components / files, key design decisions) and link it to the name]

| # | Category | Type | Module | Points | Member(s) | Details |
|---|---|---|---|---|---|---|
| 1 | Web | Minor | Use a frontend framework (React) | 1 | bewong, dlippelt | [link](docs/modules/xxx.md) |
| 2 | Web | Minor | Use a backend framework (FastAPI) | 1 | bewong, spyun | [link](docs/modules/xxx.md) |
| 3 | Web | Major | Real-time features using WebSockets | 2 | bewong, jboon, tmitsuya | [link](docs/modules/xxx.md) |
| 4 | Web | Major | User interaction (chat, profile, friends) | 2 | bewong, spyun | [link](docs/modules/xxx.md) |
| 5 | Web | Minor | Use an ORM for the database | 1 | bewong, spyun | [link](docs/modules/xxx.md) |
| 6 | Web | Minor | Custom design system (10+ reusable components) | 1 | bewong, dlippelt | [link](docs/modules/xxx.md) |
| 7 | User Management | Major | Standard user management and authentication | 2 | bewong, spyun | [link](docs/modules/xxx.md) |
| 8 | User Management | Minor | Remote authentication with OAuth 2.0 | 1 | bewong, spyun | [link](docs/modules/xxx.md) |
| 9 | User Management | Minor | Two-factor authentication (2FA) | 1 | bewong, spyun | [link](docs/modules/xxx.md) |
| 10 | Gaming and UX | Major | Complete web-based game | 2 | jboon, tmitsuya | [link](docs/modules/xxx.md) |
| 11 | Gaming and UX | Major | Remote players | 2 | jboon, tmitsuya | [link](docs/modules/xxx.md) |
| 12 | Gaming and UX | Minor | Game customization options | 1 | dlippelt, tmitsuya | [link](docs/modules/xxx.md) |
| | | | **Total** | **17** | | |


[To be considered]
Major: A public API to interact with the database with a secured API key, rate limiting, documentation, and at least 5 endpoints: 2 (maybe, we did some)
Minor: Support for additional browsers. (maybe, need to take a look): 1

---

## Individual Contributions
>[Subject says: Detailed breakdown of what each team member contributed. Specific features, modules, or components implemented by each person. Any challenges faced and how they were overcome.]


[To team: A detailed breakdown of your work: features, modules and components you implemented, and the challenges you faced and how you solved them. Be specific and honest; link to the main pull requests if useful.]

### bewong

- **Contributions**: xxx
- **Challenges**: xxx

### jboon

- **Contributions**: xxx
- **Challenges**: xxx

### dlippelt

- **Contributions**: xxx
- **Challenges**: xxx

### tmitsuya

- **Contributions**: xxx
- **Challenges**: xxx

### spyun

- **Contributions**: xxx
- **Challenges**: xxx

---

## Resources
>[Subject says: Section listing classic references related to the topic (documentation, articles, tutorials, etc.), as well as a description of how AI was used — specifying for which tasks and which parts of the project.]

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
[To team: add the references you actually used. Suggested starting list:]

### Use of AI

[To team: Describe how you used AI tools, for which tasks and which parts of the project.]

- **bewong**: xxx 

- **jboon**: xxx

- **dlippelt**: xxx

- **tmitsuya**: xxx

- **spyun**: xxx

---

## Known Limitations

[To team: keep this list up to date before the evaluation.]
1. Browser support: (TBC)
2. Device support: only desktop?
3. Session expiration: The application currently requires users to authenticate again when their access token expires. Automatic session renewal is not implemented.
4. Multiplayer reconnection: which disconnection and reconnection scenarios are supported?
5. Browser navigation: refresh, back and forward work consistently?
6. HTTPS: self-signed certificates

---

## License and Credits

- Math Crawler was developed by bewong, jboon, dlippelt, tmitsuya and spyun as part of the 42 curriculum.
