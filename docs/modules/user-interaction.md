# User interaction (chat, profile, friends)

**Type**: Web · Major (2 pts) · **Member(s)**: bewong, spyun, dlippelt

---

## Why we chose it

Math Crawler is designed around cooperative gameplay. Profiles, friendships, chat, presence and invitations create a social environment that allows players to find friends, communicate and organize cooperative games.

These features are interconnected rather than independent, making consistent user relationships and shared application state important architectural considerations.

---

## How it was implemented

- **Profiles:** Users manage their own profiles and view public profiles at `/profile/<username>`.
- **Friendships:** The backend handles sending, accepting and declining requests and removing friends. User pairs are stored in a fixed order with uniqueness constraints to prevent duplicate records.
- **Chat:** Friends exchange private messages in real time, with conversation history persisted in the database.
- **State synchronization:** HTTP APIs provide data and perform operations, while WebSocket events update shared frontend state for friendship changes, presence and other social events.

---

## Challenges

- **Data integrity and concurrent actions.** Friend requests and friendships involve two users who may perform conflicting actions simultaneously. We used normalized user pairs and database uniqueness constraints to prevent duplicate relationships rather than relying solely on frontend checks or application-level queries.
- **Authorization and privacy.** Social features require more than identifying the authenticated user. The backend must also determine whether the user is permitted to perform a particular action, such as accessing a conversation. Centralizing these checks adds backend complexity but prevents the frontend from becoming the security authority.
- **Real-time consistency.** Friendship changes, presence updates and requests must remain consistent across different pages and connected clients. We used shared application state and WebSocket notifications to avoid repeated polling. This improves responsiveness but introduces additional synchronization and connection lifecycle requirements.

**Contributions**

- dlippelt: Friends, chat and profile UI (#10, #12, #16, #17, #100).
- spyun: Chat backend and API integration (#22, #29, #55).
- bewong: Friends backend, presence and real-time friend updates (#18, #80, #88), with frontend integration and related refactoring.
