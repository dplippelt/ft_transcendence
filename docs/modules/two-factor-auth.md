# Two-factor authentication (2FA)

**Type**: User Management · Minor (1 pt) · **Member(s)**: bewong

---

## Why we chose it

Authentication based solely on a password or external identity provider may not provide sufficient protection if the primary credential is compromised.

We chose TOTP-based two-factor authentication because it is widely supported by authenticator applications, can generate verification codes offline and does not require an external SMS or email delivery service.

Recovery codes provide an alternative authentication mechanism when users lose access to their authenticator.

---

## How it was implemented

### Enrollment

- Users can enable two-factor authentication through their account settings. The backend generates a TOTP secret, which the user registers in an authenticator application through a QR code. The user verifies a generated code to complete the setup.

### Authentication flow

- Two-factor authentication is integrated with both username/password and Google authentication. When 2FA is enabled, successful primary authentication is followed by a second verification step before full access to the application is granted.

### Secret storage and recovery

- TOTP secrets are encrypted before being stored in the database, using an encryption key maintained separately from the database.
- Single-use recovery codes provide an alternative when the user loses access to their authenticator. Recovery codes are stored as HMAC hashes rather than plaintext.

### Account security and maintenance

- Additional verification is required for sensitive account changes. A key rotation procedure is provided through the Makefile to support encryption key management.

---

## Challenges

- **Secure storage of authentication secrets.** Unlike passwords, TOTP secrets must remain accessible to the server to verify authentication codes. We encrypted these secrets using a key stored outside the database. This provides additional protection against database-only exposure but introduces encryption key management responsibilities.
- **Recovery mechanisms.** Recovery codes must be usable when the authenticator is unavailable without becoming reusable credentials. We implemented single-use recovery codes stored as HMAC hashes, balancing account recoverability with security.
- **Authentication flow integration.** Both password-based and Google authentication must respect the application's 2FA requirements. Completing the primary authentication step must not automatically grant full access when a second factor is required.
- **Security versus usability.** Additional verification for sensitive account changes improves protection but introduces friction. We use verification requirements where sensitive credentials or authentication settings are affected, while keeping normal authenticated interactions accessible.
- **Encryption key management.** Protecting TOTP secrets requires an operational strategy for managing and rotating encryption keys. Key rotation introduces additional complexity but is necessary to address potential key compromise and maintain control over sensitive authentication data.

**Contributions**

- bewong: TOTP enrollment and verification, recovery codes, integration with authentication and key management (#50, #56).
