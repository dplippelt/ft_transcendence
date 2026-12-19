# Use a backend framework (FastAPI)

**Type**: Web · Minor (1 pt) · **Member(s)**: spyun, bewong

---

## Why we chose it

We chose FastAPI because the application requires both conventional request-response APIs and real-time WebSocket communication. Using one backend framework allows authentication, user management, social features and the game server to operate within a consistent application structure.

Pydantic validation, dependency injection and automatically generated OpenAPI documentation also support clearly defined API contracts and parallel frontend and backend development.

---

## How it was implemented

- Request handling: Versioned routers (`api/v1`) expose endpoints; services handle business logic and database operations.
- API contracts: Pydantic schemas validate requests and define responses. Shared dependencies provide functionality such as resolving the authenticated user, while centralized error codes allow the frontend to display consistent messages.
- Configuration: `pydantic-settings` manages backend configuration separately from application logic.

---

## Challenges

- **Defining architectural boundaries.** As the backend grew, separating request handling, business logic and database access became increasingly important. We organized the application into routers, services, schemas and models to improve maintainability and reduce duplicated logic. Although this introduces more abstraction, it helps prevent endpoints from becoming tightly coupled to database operations.
- **Consistent API contracts.** Different endpoints initially required their own validation and error-handling logic. Centralized error codes and consistent API responses helped establish a predictable contract between the frontend and backend.
- **Validation and trust boundaries.** Frontend validation improves usability, but cannot be trusted as a security mechanism. The backend independently enforces validation rules. Maintaining validation on both sides introduces some duplication, which we accept to provide immediate user feedback without compromising security.

**Contributions**

- spyun: Project structure, user, chat and lobby endpoints, rate limiting and API error codes (#2, #22, #24, #34, #36, #39, #43, #45, #48, #49, #54).
- bewong: Authentication, friend chat, google link, user routers, input validation (#8, #11, #25, #28, #32, #33, #91, #92).
