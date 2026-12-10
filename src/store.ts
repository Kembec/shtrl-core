// D1 access for links and quotas. Reads are authoritative: nothing here is cached.

export interface LinkRecord {
  code: string;
  destination: string;
  host: string;
  created_at: number;
  expires_at: number;
  status: "active" | "disabled";
  review: number;
}

export interface NewLink {
  code: string;
  destination: string;
  host: string;
  createdAt: number;
  expiresAt: number;
  review: boolean;
}

// Returns false when the code already exists; an existing row is never overwritten.
export async function insertLink(db: D1Database, link: NewLink): Promise<boolean> {
  const row = await db
    .prepare(
      `INSERT INTO links (code, destination, host, created_at, expires_at, review)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (code) DO NOTHING
       RETURNING code`,
    )
    .bind(link.code, link.destination, link.host, link.createdAt, link.expiresAt, link.review ? 1 : 0)
    .first<{ code: string }>();
  return row !== null;
}

export async function findLink(db: D1Database, code: string): Promise<LinkRecord | null> {
  return db.prepare("SELECT * FROM links WHERE code = ?").bind(code).first<LinkRecord>();
}

export async function incrementQuota(db: D1Database, clientKey: string, windowStart: number): Promise<number> {
  const row = await db
    .prepare(
      `INSERT INTO quota (client_key, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT (client_key, window_start) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(clientKey, windowStart)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

export async function deleteExpired(db: D1Database, linksBefore: number, quotaBefore: number): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM links WHERE expires_at < ?").bind(linksBefore),
    db.prepare("DELETE FROM quota WHERE window_start < ?").bind(quotaBefore),
  ]);
}
