*This project has been created as part of the 42 curriculum by bewong, jboon, dlippelt, tmitsuya, spyun.*

# Math Crawler
[To team: please check below]

This project is the final project of the 42 common core - ft_transcendence - aiming to build a web application as a team. The goal of this project is to learn: 
- how to design a product from scratch
- how to organize a team
- how to split tasks
- how to manage a project
- how to learn and adapt to new technologies.

This project implements a solo and co-op dungeon crawling game with a card-based combat system, inspired by games like [Slay the Spire](https://en.wikipedia.org/wiki/Slay_the_Spire), adapted into a 2D web-based game with light educational elements.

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

**Math Crawler**: a dungeon crawler with a card-based combat system.
- Explore dungeons and fight monsters by building equations from number and operator cards to hit target numbers and deal damage.
- Defeat every monster on a level to unlock the door to the exit, and make your way through all levels to win.
- Play alone or team up with a friend in local or online co-op. 
- Sign in with a username and password or with Google (OAuth2.0), optionally protected by two-factor authentication, to play the co-op modes

### Target Audience
- Ages 12+ who enjoy dungeon crawlers and light strategy.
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
| Docker Engine | [To team: tested version] | All services run in containers. |
| Docker Compose | v2 (`docker compose`) | Used by the Makefile. |
| GNU Make | any | Entry point for all commands. |
| Python 3 | any 3.x on the host | Used by `scripts/env.sh` to generate secrets on first setup. |
| `sudo` | — | Only for `make fclean` (removes the data folder under `$HOME/ft_transcendence`). |

The containers use Node.js 22 (frontend), Python 3.13 (backend) and PostgreSQL 16 (database);

### Configuration (`.env` files)
[To bewong: please check below]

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
[To bewong: please check below]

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

   [To team: update when HTTPS (a reverse proxy?) is added.]

5. Stop the containers.

   ```bash
   make down
   ```

### How to play

[To team: it might be better to create another README for this and link to it]

### Other useful commands
[To bewong: please check below and add any other useful commands if we have]

| Command | Description |
|---|---|
| `make re` | Rebuild, run the checks and start again. |
| `make check` | Build the frontend (type check) and lint the backend. |
| `make test` | Run the backend test suite (pytest). |
| `make test-frontend` | Run the frontend tests (Vitest). |
| `make lint-backend` | Run Ruff on the backend. |
| `make reset-db` | Delete the database volume and start again with an empty database. |
| `make fclean` | Remove containers, volumes, local data and `node_modules`. |

---

## Team Information
>[Subject says: For each team member mentioned at the top of the README.md, you must provide: Assigned role(s): PO, PM, Tech Lead, Developers, etc. Brief description of their responsibilities.]

[To team: now we have to decide who is on which role. Here's my initial idea below. please check each responsibilities and modify them properly]

| Member | Login | Role(s) | Responsibilities |
|---|---|---|---|
| Bell Wong | bewong | Project Manager, Developer | Facilitating team meetings, tracking progress and next steps |
| José Boon | jboon | Product Owner, Developer | Making decisions on product features, designing the dungeon system |
| Dominique Lippelt | dlippelt | Tech Lead, Developer | Making the design system, ensuring code quality, and reviewing critical code changes |
| Takato Mitsuya | tmitsuya | Developer | Designing and developing the combat system, synchronization with the server in online co-op |
| Seungah Pyun | spyun | Developer | Developing basic endpoints and database schemas |

---

## Project Management
>[Subject says: How the team organized the work (task distribution, meetings, etc.). Tools used for project management (GitHub Issues, Trello, etc.). Communication channels used (Discord, Slack, etc.).]

### Work organization
[To team: please check below]

- **Product requirements first.** Before writing any code, the whole team discussed the project together and wrote a Product Requirements Document (PRD) describing the concept of the game, its features, and the modules we would implement. It served as our shared reference for the rest of the project.

- **Split by layer.** Based on the PRD, we divided the product into layers and gave each part a lead, who is mainly responsible for it, and supporting members:

  | Layer | Part | Lead | Support |
  |---|---|---|---|
  | Frontend UI | Pages, menus, user interface | dlippelt | bewong |
  | Game and rendering | Dungeon (exploration, map generation) | jboon | tmitsuya |
  | | Combat (card selection, attacks, turn switching, animations)| tmitsuya | jboon |
  | Communication | HTTP | bewong | spyun |
  | | Real-time communication (WebSockets) | tmitsuya | bewong |
  | Backend | API and database access | spyun | bewong |
  | | Game server: Dungeon | jboon | tmitsuya |
  | | Game server: Combat | tmitsuya | jboon |
  
- **Sub-teams.** Each feature was handled by a sub-team of at least two members: the lead of that part, and the others who supported the work and reviewed the code. As a result, every piece of code was reviewed and discussed in detail by someone who knew the context.

- **Task management.** The features defined in the PRD were turned into Linear tickets, so the whole team could follow the progress of the project in one place. When a lead found that their part needed a new feature or change, they created the ticket themselves. Each ticket was implemented on its own branch and merged through a GitHub pull request after code review.

- **Weekly meeting.** Once a week, the whole team met to share progress: each member reported on their work in turn, so that everyone kept an overview of the whole project. Sub-teams also met on their own whenever they needed to discuss their feature in more detail.

- **Design changes.** When something had to change from the initial design, it was discussed and decided together at the weekly meeting.

### Tools

- **Google Docs** for writing and sharing the PRD.
- **Google Meet** for the weekly meetings.
- **Linear** for task management.
- **Git and GitHub** for version control and hosting the codebase.
- **GitHub pull requests** for code review and merging.

### Communication

- **Slack** for day-to-day communication.

---

## Technical Stack
>[Frontend technologies and frameworks used. Backend technologies and frameworks used. Database system and why it was chosen. Any other significant technologies or libraries. Justification for major technical choices.]

### Frontend
[To dlippelt / jboon: check these and add anything else]
- **React** with **TypeScript** and **Vite**: UI pages (menus, auth, profile, friends, lobbies, chat, settings).
- **React Router**: client-side routing.
- **Phaser 4**: the game itself (dungeon, movement, combat scenes). Phaser and React communicate through an event bus.

### Backend
[To spyun: check these and add anything else]
- **FastAPI**: REST API and WebSockets.
- **SQLAlchemy** (ORM).
- **Pydantic** / pydantic-settings: request / response validation and configuration.

### Database
[To spyun: describe why it was chosen]
- **PostgreSQL 16**.

### Infrastructure

- **Docker** and **Docker Compose**: one container each for the frontend, backend and database.
- **GNU Make** and shell scripts (`scripts/`): setup, secret generation, migrations and tests.

### Justification of major technical choices

[To team: why each major choice was made]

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


---

## Modules
>[Subject says: List of all chosen modules (Major and Minor). Point calculation (Major = 2pts, Minor = 1pt). Justification for each module choice, especially for custom "Modules of choice". How each module was implemented. Which team member(s) worked on each module.]

[To team: The members are just inferred so check and modify them if it's wrong. Create a docs/modules/*.md file for each module to explain in more detail: **Why we chose it**, and **How it was implemented** (main components / files, key design decisions) and link it to the name]

| # | Category | Type | Module | Points | Member(s) | Details |
|---|---|---|---|---|---|---|
| 1 | Web | Minor | Use a frontend framework (React) | 1 | bewong, dlippelt | [link](docs/modules/xxx.md) |
| 2 | Web | Minor | Use a backend framework (FastAPI) | 1 | bewong, jboon, spyun | [link](docs/modules/xxx.md) |
| 3 | Web | Major | Real-time features using WebSockets | 2 | bewong, jboon, tmitsuya, spyun | [link](docs/modules/xxx.md) |
| 4 | Web | Major | User interaction (chat, profile, friends) | 2 | bewong, spyun | [link](docs/modules/xxx.md) |
| 5 | Web | Minor | Use an ORM for the database | 1 | bewong, spyun | [link](docs/modules/xxx.md) |
| 6 | Web | Minor | Custom design system (10+ reusable components) | 1 | dlippelt | [link](docs/modules/xxx.md) |
| 7 | User Management | Major | Standard user management and authentication | 2 | bewong | [link](docs/modules/xxx.md) |
| 8 | User Management | Minor | Remote authentication with OAuth 2.0 | 1 | bewong | [link](docs/modules/xxx.md) |
| 9 | User Management | Minor | Two-factor authentication (2FA) | 1 | bewong | [link](docs/modules/xxx.md) |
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


---

## License and Credits

- [To team]
