export async function insertSession(executor, { userId, tokenId, expiresAt }) {
  await executor.query(
    "INSERT INTO user_sessions (user_id, token_id, expires_at) VALUES ($1, $2, $3)",
    [userId, tokenId, expiresAt],
  );
}

export async function revokeSessionByTokenId(executor, tokenId) {
  await executor.query(
    "UPDATE user_sessions SET revoked_at = now() WHERE token_id = $1 AND revoked_at IS NULL",
    [tokenId],
  );
}

export async function revokeAllSessionsForUser(executor, userId) {
  await executor.query(
    "UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
    [userId],
  );
}
