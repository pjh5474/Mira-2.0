// Product Foundation slice 1: the minimal global directory (one Durable Object, "directory"). It holds only what must be global:
// stable user identities, authentication-provider bindings, organization discovery and the public institution catalogue. It makes no
// authorization decision about organization content: membership and roles are authoritative in each organization's own store.
import { DurableObject } from "cloudflare:workers";

const MIGRATIONS: string[][] = [[
  "CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT, created_at INTEGER NOT NULL)",
  "CREATE TABLE identities (issuer TEXT NOT NULL, subject TEXT NOT NULL, user_id TEXT NOT NULL, bound_at INTEGER NOT NULL, PRIMARY KEY (issuer, subject))",
  "CREATE TABLE organizations (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE TABLE user_orgs (user_id TEXT NOT NULL, org_id TEXT NOT NULL, PRIMARY KEY (user_id, org_id))",
  "CREATE TABLE invitation_index (invitation_id TEXT PRIMARY KEY, email TEXT NOT NULL, org_id TEXT NOT NULL)",
  "CREATE TABLE institutions (id TEXT PRIMARY KEY, name TEXT NOT NULL, country TEXT, created_at INTEGER NOT NULL)"
]];
type Row = Record<string, SqlStorageValue>;

export class Directory extends DurableObject<Env> {
  #ready = false;
  #sql<T extends Row = Row>(q: string, ...a: SqlStorageValue[]): T[] {
    if (!this.#ready) {
      this.#ready = true;
      const sql = this.ctx.storage.sql;
      sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
      const current = Number(sql.exec<{ v: string }>("SELECT v FROM meta WHERE k = 'schema'").toArray()[0]?.v ?? 0);
      for (let v = current; v < MIGRATIONS.length; v++) this.ctx.storage.transactionSync(() => {
        for (const s of MIGRATIONS[v]!) sql.exec(s);
        sql.exec("INSERT INTO meta (k, v) VALUES ('schema', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", String(v + 1));
      });
    }
    return this.ctx.storage.sql.exec<T>(q, ...a).toArray();
  }

  /** Mira's stable user id for a verified provider identity, or null (not yet bound). */
  async resolve(issuer: string, subject: string) {
    return this.#sql<{ user_id: string }>("SELECT user_id FROM identities WHERE issuer = ? AND subject = ?", issuer, subject)[0]?.user_id ?? null;
  }
  /** Binds a verified identity to a user, creating the user once. Called only when the identity accepts an explicit invitation. */
  async bind(issuer: string, subject: string, email: string, name: string | null) {
    const known = await this.resolve(issuer, subject);
    if (known) return known;
    const userId = `u-${crypto.randomUUID()}`;
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)", userId, email.toLowerCase(), name, Date.now());
      this.#sql("INSERT INTO identities (issuer, subject, user_id, bound_at) VALUES (?, ?, ?, ?)", issuer, subject, userId, Date.now());
    });
    return userId;
  }
  async user(userId: string) { return this.#sql<{ id: string; email: string; name: string | null }>("SELECT id, email, name FROM users WHERE id = ?", userId)[0] ?? null; }

  async addOrganization(orgId: string, name: string) {
    this.#sql("INSERT OR IGNORE INTO organizations (id, name, created_at) VALUES (?, ?, ?)", orgId, name, Date.now());
  }
  /** Discovery only: which organizations to ask. Each organization decides membership itself. */
  async organizationsOf(userId: string) {
    return this.#sql<{ id: string; name: string }>("SELECT o.id, o.name FROM user_orgs u JOIN organizations o ON o.id = u.org_id WHERE u.user_id = ?", userId);
  }
  /** Operator activity check (PF-06): organization ids only. */
  async organizationIds() { return this.#sql<{ id: string }>("SELECT id FROM organizations ORDER BY created_at"); }
  async linkUser(userId: string, orgId: string) { this.#sql("INSERT OR IGNORE INTO user_orgs (user_id, org_id) VALUES (?, ?)", userId, orgId); }
  async indexInvitation(invitationId: string, email: string, orgId: string) {
    this.#sql("INSERT OR IGNORE INTO invitation_index (invitation_id, email, org_id) VALUES (?, ?, ?)", invitationId, email.toLowerCase(), orgId);
  }
  async organizationsInvited(email: string) {
    return this.#sql<{ org_id: string }>("SELECT DISTINCT org_id FROM invitation_index WHERE email = ?", email.toLowerCase()).map((r) => r.org_id);
  }

  // Public institution reference identities (global; organization notes about an institution are organization records, not here).
  async institutions() { return this.#sql("SELECT id, name, country FROM institutions ORDER BY name"); }
  async institution(id: string) { return this.#sql<{ id: string; name: string }>("SELECT id, name FROM institutions WHERE id = ?", id)[0] ?? null; }
  async addInstitution(name: string, country: string | null) {
    const id = `inst-${crypto.randomUUID()}`;
    this.#sql("INSERT INTO institutions (id, name, country, created_at) VALUES (?, ?, ?, ?)", id, name.slice(0, 160), country?.slice(0, 2) ?? null, Date.now());
    return id;
  }
}
