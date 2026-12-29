import { getStatusId } from "./referenceRepository.js";

export async function createUserWithRoles(executor, { displayName, email, passwordHash, roles }) {
  const activeStatusId = await getStatusId(executor, "account_statuses", "active");

  const { rows } = await executor.query(
    `INSERT INTO users (display_name, email, password_hash, account_status_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, display_name, email`,
    [displayName, email, passwordHash, activeStatusId],
  );

  const user = rows[0];
  if (!user) return null;

  // A-04: a new account acts as both seeker and owner. Roles come from the roles table.
  await executor.query(
    `INSERT INTO user_roles (user_id, role_id)
     SELECT $1, r.id FROM roles r
      WHERE r.name = ANY($2::text[])
     ON CONFLICT DO NOTHING`,
    [user.id, roles],
  );

  return {
    id: Number(user.id),
    displayName: user.display_name,
    email: user.email,
    roles: [...roles],
  };
}

export async function findUserByEmailWithAuth(executor, email) {
  const { rows } = await executor.query(
    `SELECT u.id, u.display_name, u.email, u.password_hash,
            st.code AS account_status,
            COALESCE(array_agg(r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles
       FROM users u
       LEFT JOIN account_statuses st ON st.id = u.account_status_id
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
      WHERE u.email = $1
      GROUP BY u.id, st.code`,
    [email],
  );
  return rows[0] || null;
}

export async function findUserByActiveSession(executor, tokenId, userId) {
  const { rows } = await executor.query(
    `SELECT u.id, u.display_name, u.email, st.code AS account_status,
            COALESCE(array_agg(r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles
       FROM user_sessions sess
       JOIN users u ON u.id = sess.user_id
       LEFT JOIN account_statuses st ON st.id = u.account_status_id
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
      WHERE sess.token_id = $1
        AND u.id = $2
        AND sess.revoked_at IS NULL
        AND sess.expires_at > now()
      GROUP BY u.id, st.code`,
    [tokenId, userId],
  );

  const row = rows[0];
  if (!row) return null;

  return {
    id: Number(row.id),
    displayName: row.display_name,
    email: row.email,
    accountStatus: row.account_status,
    roles: row.roles,
  };
}
