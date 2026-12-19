# Standard user management and authentication

**Type**: User Management · Major (2 pts) · **Member(s)**: bewong, spyun, dlippelt

---

## Why we chose it

User management provides the foundation for profiles, friendships, chat, multiplayer lobbies and account security. We wanted a consistent account and authentication system that could support different sign-in methods without duplicating user management logic.

JWT-based authentication provides a common mechanism for protecting HTTP resources, while password authentication, Google authentication and 2FA integrate with the application's local user identity.

---

## How it was implemented

- **Identity and authentication:** The `users` and `auth_accounts` tables separate user data from sign-in methods. Passwords are hashed using Argon2; JWTs authenticate access to protected resources.
- **Profile management:** Users can update their username, display name, password and avatar, and view public profiles. Usernames are unique regardless of capitalization.
- **Session management:** The frontend detects invalid sessions centrally and coordinates logout with routing and active application state.
- **Account deletion:** Database cascades remove associated records, and application logic notifies affected users of relationship changes.

---

## Challenges

- **Separating identity from authentication methods.** A user may authenticate through different mechanisms while retaining the same application identity. Separating user accounts from authentication methods improves extensibility and supports linking or unlinking Google authentication, but introduces additional account management and security considerations.
- **Session and state ownership.** Authentication affects protected routes, HTTP requests, WebSocket connections, lobbies and active game sessions. Handling authentication failures independently in each component would introduce duplicated logic and inconsistent behavior. We worked on centralizing session invalidation and coordinating cleanup across application components.
- **Session management trade-offs.** Automatic session renewal could improve usability but would introduce additional token lifecycle, revocation and synchronization requirements. Given the existing architecture and project scope, we prioritized centralized session expiration handling and required users to authenticate again when their session expires.
- **Account lifecycle and data integrity.** Account deletion affects related database records, friendships, uploaded files and runtime state. Database cascading relationships simplify persistent data cleanup, while application-level logic is needed to coordinate effects on connected users and active sessions.

**Contributions**

- bewong: Authentication, password and profile management, avatar upload, presence, session expiration and account deletion (#8, #11, #32, #35, #41, #80, #101).
- spyun: User endpoints and rate limiting for login and registration (#24, #45).
- dlippelt: Profile, settings and account deletion UI, case-insensitive usernames and profile URLs (#10, #98, #100).
