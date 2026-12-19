# Real-time features using WebSockets

**Type**: Web · Major (2 pts) · **Member(s)**: bewong, spyun, tmitsuya, jboon

---

## Why we chose it

Chat, presence, friend requests, lobby invitations and multiplayer gameplay require timely updates between clients and the server. Polling would introduce repeated HTTP requests, unnecessary traffic and delays in delivering updates.

WebSockets provide persistent, bidirectional communication. We separated general application communication from gameplay communication because they have different message types, lifecycles and synchronization requirements.

---

## How it was implemented

- Application socket: One shared connection per client, managed through a React context, carries chat, presence, friendship and lobby events.
- Game socket: A separate connection sends player inputs and receives authoritative game snapshots at a fixed tick rate.
- Authentication: An authenticated HTTP request obtains a single-use ticket. Tickets expire after 30 seconds, are stored as hashes and are validated and consumed when connecting.
- Connection lifecycle: On the game socket, the regular traffic works as the heartbeat: the server sends a snapshot every tick and the client sends one action per tick. The client stops sending after 500 ms without a snapshot and reconnects after 3 s (up to 5 attempts); the server drops a player after 10 s without input. Close codes decide whether to reconnect (1000 and 1008 are final, any other code retries). After a reconnect, action sequence numbers restart from 1 on both sides and the next full snapshot restores the game.

---

## Challenges

- **Communication boundaries.** Creating separate connections for every social feature would increase connection management complexity. We consolidated social and lobby events into one shared application WebSocket while retaining a separate game socket for gameplay. This reduces unnecessary connections while keeping gameplay synchronization independent of general application events.
- **Secure WebSocket authentication.** Browser WebSocket connections cannot set arbitrary authentication headers. Passing a regular JWT through the connection URL introduces token exposure risks. We addressed this through short-lived, single-use tickets stored as hashes. This adds an extra HTTP request and server-side ticket management, but reduces the impact of an exposed connection credential.
- **Connection reliability.** Persistent connections introduce challenges such as silent disconnections, stale presence information and inconsistent client state. Heartbeats, watchdogs, reconnection and server-state resynchronization help address these issues.
- **Authentication lifecycle.** WebSocket connections have a different lifecycle from HTTP requests. Introducing automatic session renewal and continuous connection authorization would increase coordination between authentication, connection tickets and active game sessions. We prioritized centralized session expiration handling and incremental improvements over a larger session management refactor.
- **Slow connections.** At first, snapshots were bigger than a slow client's bandwidth, and the server sent them to each client in turn, so one slow player delayed the other. Snapshots now carry only the player's own combat (about 1.8 kB in combat, 350 B in the dungeon), each connection has its own sender task that always sends the latest snapshot, and a backlog of idle inputs is skipped so movement does not lag.
- **Reconnecting without losing or replaying anything.** After a reload, the server kept the last sequence number of the old connection and dropped every new action, and the client replayed combat animations it had already shown. The server now resets the sequence and action queue on (re)connect, and the client resumes from the latest combat event.

**Contributions**

- bewong: Shared socket, tickets, presence and notifications (#76, #79, #80, #83, #88).
- spyun: Chat delivery (#22).
- jboon: Game session connection management (#47).
- tmitsuya: Game synchronization and reconnection (#82, #84, #96, #97, #102)**, slow-connection handling (#113).** .
