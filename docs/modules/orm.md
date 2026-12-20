# Use an ORM for the database

**Type**: Web · Minor (1 pt) · **Member(s)**: spyun, bewong

---

## Why we chose it

The application manages interconnected relational data, including users, authentication methods, friendships, messages and multiplayer lobbies. SQLAlchemy provides a consistent way to represent these relationships and perform database operations through Python models.

Using an ORM reduces repetitive SQL and integrates database access into the service layer, while PostgreSQL constraints and transactions remain responsible for enforcing data integrity.

---

## How it was implemented

- **Data modeling:** SQLAlchemy 2.0 typed models define relationships, foreign keys, cascading deletes, unique and check constraints. Eager loading is used where needed.
- **Database operations:** Services use the ORM to query and modify data. Transactions and row-level locking protect concurrent lobby operations.
- **Schema evolution and testing:** SQL migrations in `services/backend/migrations` update existing schemas. Backend tests run against PostgreSQL rather than SQLite.

---

## Challenges

- **Abstraction versus database control.** An ORM simplifies common database operations but does not eliminate the need to understand SQL, transactions, relationships and query behavior. We used SQLAlchemy models alongside explicit database constraints, transactions and row-level locking where consistency was important.
- **Concurrent operations.** Multiple users may modify related data simultaneously, particularly when creating or joining lobbies. Application-level checks alone cannot guarantee consistency, so database constraints and transaction boundaries are needed to prevent invalid states.
- **Database testing accuracy.** SQLite provided a lightweight testing environment but did not accurately reproduce some PostgreSQL behavior, particularly foreign key enforcement and locking. We migrated backend tests to PostgreSQL, accepting additional infrastructure and execution overhead in exchange for more representative and reliable tests.

**Contributions**

- spyun: Chat and lobby models and services, row-level locking for concurrent lobby joins, and a composite index for chat queries (#22, #34, #36, #52).
- bewong: User, authentication and friendship models (#8, #18), and migration of backend testing to PostgreSQL (#81).
