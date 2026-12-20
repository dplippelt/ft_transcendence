# Use a frontend framework (React)

**Type**: Web · Minor (1 pt) · **Member(s)**: dlippelt, bewong

---

## Why we chose it

Math Crawler combines a game engine with a stateful web application that includes authentication, profiles, friends, chat, lobbies and settings. React allows us to separate the application interface from the game engine, build reusable components and manage application state independently of the game lifecycle.

TypeScript provides typed interfaces between components, API responses and shared application state, which is particularly valuable when multiple developers work on interconnected features.

---

## How it was implemented

- UI and routing: React 19, TypeScript and Vite; page components and shared UI components are separated. React Router 7 handles navigation, protected routes and game settings in the URL.
- Application state: Contexts manage authentication, friends, chat, lobbies, WebSocket connections and settings. The API layer separates HTTP communication from presentation logic.
- Game integration: Phaser renders the game world, while React renders the HUD, controls and menus. A shared event bus exchanges game state and actions between them.

---

## Challenges

- **Separation of responsibilities.** React and Phaser have different rendering models and lifecycles. We separated application UI and state management from game logic and used an event bus to communicate between them. This introduced an additional communication layer but reduced direct dependencies between the two systems.
- **Shared state management.** Authentication, friends, presence and lobby state must remain consistent across different pages. We used React contexts to manage shared state instead of duplicating logic within individual pages. The trade-off is that context dependencies and lifecycle management require careful coordination.
- **Parallel development.** Developing UI components against mock data allowed frontend and backend development to progress independently. However, integrating the actual APIs required reworking parts of the frontend logic and aligning data contracts and component responsibilities.

**Contributions**

- dlippelt: UI structure, routing, contexts and React–Phaser integration.
- bewong: API layer, shared WebSocket context, authentication and session state.
