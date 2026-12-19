# Remote authentication with OAuth 2.0

**Type**: User Management · Minor (1 pt) · **Member(s)**: bewong

---

## Why we chose it

Google authentication provides an alternative to username/password authentication, allowing users to sign in using an existing identity provider.

We initially used a frontend-driven Google authentication approach. As we clarified the project requirements and evaluated browser compatibility and security considerations, we refactored the implementation into a backend-driven OAuth 2.0 authorization code flow.

This establishes a clearer boundary between the frontend, the external identity provider and the application's authentication system.

---

## How it was implemented

- **Flow initiation:** The backend creates temporary OAuth flow state and initiates a browser redirect to Google using PKCE.
- **Callback:** Google redirects the browser back to the backend. The backend checks state and browser binding, exchanges the authorization code and validates the returned identity, including the nonce. Flow state expires after 10 minutes.
- **Account integration:** The verified Google identity is associated with a local account. Users can link or unlink Google, and accounts with 2FA must complete the additional verification step.
- **Configuration:** The client secret stays in `.env.secrets`. The callback URI is derived from `PUBLIC_ORIGIN` and registered with Google.

---

## Challenges

- **Architecture and project requirements.** The initial Google authentication implementation relied on Google's frontend SDK. To meet the project requirements and establish clearer responsibility boundaries, we refactored it into a backend-driven OAuth 2.0 authorization code flow. This required restructuring the authentication process while preserving account linking and compatibility with 2FA.
- **Browser compatibility.** Differences in browser behavior, including popups and FedCM, introduced additional complexity. The server-side redirect flow reduced reliance on browser-specific authentication mechanisms.
- **Protecting the authentication flow.** The backend manages the provider communication and sensitive credentials. Server-side flow state, PKCE, state and nonce validation, browser binding and expiration protect the authentication process against unauthorized or invalid use.

**Contributions**

- bewong: Google linking and unlinking (#28, #33); server-side redirect flow with PKCE (#93).
