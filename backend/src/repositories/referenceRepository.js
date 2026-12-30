// Reference/lookup SQL: property types, neighborhoods, and status lookup tables.
// SECURITY (SQL injection prevention): every SQL statement below is a static string
// literal. Identifiers (table names) are never interpolated from variables — status
// lookups select a complete pre-written SQL string from a frozen whitelist map,
// and every user-influenced value is bound via PostgreSQL parameters ($1, $2, ...).

const STATUS_QUERIES = Object.freeze({
  account_statuses: "SELECT id FROM account_statuses WHERE code = $1",
  publication_statuses: "SELECT id FROM publication_statuses WHERE code = $1",
  availability_statuses: "SELECT id FROM availability_statuses WHERE code = $1",
  moderation_action_types: "SELECT id FROM moderation_action_types WHERE code = $1",
});

export async function getStatusId(executor, tableKey, code) {
  const sql = STATUS_QUERIES[tableKey];
  if (!sql) {
    throw new Error("Unsupported status table lookup.");
  }
  const { rows } = await executor.query(sql, [code]);
  if (!rows[0]) throw new Error("Missing reference status row.");
  return rows[0].id;
}

export async function listNeighborhoods(executor) {
  const { rows } = await executor.query("SELECT id, name FROM neighborhoods ORDER BY name");
  return rows;
}

export async function listPropertyTypes(executor) {
  const { rows } = await executor.query("SELECT id, name FROM property_types ORDER BY id");
  return rows;
}

export async function findPropertyType(executor, { propertyTypeId, propertyTypeName }) {
  if (propertyTypeId) {
    const { rows } = await executor.query("SELECT id, name FROM property_types WHERE id = $1", [
      propertyTypeId,
    ]);
    return rows[0] || null;
  }

  if (propertyTypeName) {
    // BR-02: property type must come from the fixed seeded list.
    const { rows } = await executor.query(
      "SELECT id, name FROM property_types WHERE lower(name) = lower($1)",
      [propertyTypeName],
    );
    return rows[0] || null;
  }

  return null;
}

export async function upsertNeighborhood(executor, name) {
  await executor.query(
    `INSERT INTO neighborhoods (name) VALUES ($1)
     ON CONFLICT (lower(name)) DO NOTHING`,
    [name],
  );
  const { rows } = await executor.query(
    "SELECT id, name FROM neighborhoods WHERE lower(name) = lower($1)",
    [name],
  );
  return rows[0] || null;
}
