# 两步验证（TOTP）/ Two-Factor Authentication (TOTP)

## 中文

管理员可以在「控制台 → 账户」页开启基于 TOTP 的两步验证（兼容 Google/Microsoft Authenticator，SHA1、6 位、30 秒步长）。开启后仅密码登录需要第二步验证。

- **OAuth 登录不受挑战**：已绑定第三方身份的账号通过 OAuth 登录时不会要求两步验证（依赖 IdP 自身的 2FA）。但当账号已开启 TOTP 时，系统会**阻止按邮箱自动绑定新的第三方身份**——需要先用密码登录，在账户页手动绑定；手动绑定前也必须先输入一次验证码或恢复码（`POST /api/v1/auth/oauth/{provider}/link/prepare`），否则仅凭一个登录会话就能挂上一条绕过两步验证的登录路径。
- **密钥加密存储**：TOTP 密钥使用派生自 `jwt.secret` 的密钥加密（AES-256-GCM）。**轮换 `jwt.secret` 会导致已有密钥无法解密**：轮换前请先关闭两步验证，或确保用户持有恢复码（恢复码不依赖密钥，轮换后仍可使用）。
- **恢复码**：每次签发 10 个，每个 16 位 base32（80 bit 熵），显示为 `xxxx-xxxx-xxxx-xxxx`；服务端只存 SHA-256 摘要。旧版本签发的 10 位恢复码在重新生成之前仍然有效。
- **应急解锁（break-glass）**：如果管理员被锁在门外，直接在数据库执行：

  ```sql
  DELETE FROM user_totp WHERE user_id = <id>;
  DELETE FROM user_recovery_codes WHERE user_id = <id>;
  ```

  即可关闭该账号的两步验证（同时清除恢复码）。

- **验证码一次性**：同一个 30 秒窗口内的验证码只能使用一次（包括用于开启两步验证的那次）。如需连续操作（如开启后立刻关闭），请等待身份验证器刷新到下一个验证码。

## English

Administrators can enable TOTP-based two-factor authentication under **Console → Account** (compatible with Google/Microsoft Authenticator: SHA1, 6 digits, 30-second steps). Once enabled, only password login requires the second step.

- **OAuth logins are not challenged**: accounts signing in through an already-linked third-party identity are not asked for a second factor (rely on the IdP's own 2FA). However, when TOTP is enabled, **auto-linking a new identity by email is blocked** — sign in with your password first and link the provider manually from the account page; manual linking also requires a verification or recovery code first (`POST /api/v1/auth/oauth/{provider}/link/prepare`), so a session alone cannot attach a sign-in path that bypasses two-factor authentication.
- **Secrets are encrypted at rest**: TOTP secrets are encrypted (AES-256-GCM) with a key derived from `jwt.secret`. **Rotating `jwt.secret` makes existing secrets undecryptable** — disable TOTP before rotating, or make sure users keep their recovery codes (recovery codes do not depend on the key and keep working after rotation).
- **Recovery codes**: 10 per batch, each 16 base32 characters (80 bits of entropy) shown as `xxxx-xxxx-xxxx-xxxx`; only the SHA-256 digest is stored. Codes issued by earlier versions (10 characters) keep working until the batch is regenerated.
- **Break-glass**: if an administrator is locked out, disable TOTP directly in the database:

  ```sql
  DELETE FROM user_totp WHERE user_id = <id>;
  DELETE FROM user_recovery_codes WHERE user_id = <id>;
  ```

- **Codes are single-use**: a code can be used only once per 30-second window (including the one used during enrollment). If you need to authenticate twice in a row (e.g. disabling right after enabling), wait for the authenticator to roll over to the next code.
