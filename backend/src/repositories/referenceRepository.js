// Reference/lookup SQL: property types, neighborhoods, and status lookup tables.
// Table names for status codes are resolved ONLY through this frozen whitelist —
// untrusted strings are never interpolated into SQL identifiers.

const STATUS_TABLES = Object.freeze({
  account_statuses: "account_statuses",
  publication_statuses: "publication_statuses",
  availability_statuses: "availability_statuses",
  moderation_action_types: "moderation_action_types",
});

export async function getStatusId(executor, tableKey, code) {
  if (!Object.hasOwn(STATUS_TABLES, tableKey)) {
    throw new Error(`Unsupported status table: ${String(tableKey)}`);
  }
  const table = STATUS_TABLES[tableKey];
  const { rows } = await executor.query(`SELECT id FROM ${table} WHERE code = $1`, [code]);
  if (!rows[0]) throw new Error(`Missing '${code}' seed in ${table}.`);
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
