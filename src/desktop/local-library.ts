import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { LIBRARY_LIMIT, LIBRARY_TITLE_LIMIT, isLibraryKind } from '../shared.js'
import type { LibraryEntry, LibraryGroup, LibraryInput, LibraryKind, LibrarySummary } from '../shared.js'

export function validateLibraryInput(value: unknown): LibraryInput | undefined {
  if (!value || typeof value !== 'object') return
  const { kind, title, body } = value as Partial<LibraryInput>
  if (!isLibraryKind(kind) || typeof title !== 'string' || typeof body !== 'string' ||
      title.length > LIBRARY_TITLE_LIMIT || body.length > LIBRARY_LIMIT || title.includes('\0') || body.includes('\0') ||
      !title.trim() || !body.trim()) return
  return { kind, title: title.trim(), body: body.trim() }
}

export class LocalLibrary {
  private readonly db: DatabaseSync

  constructor(path: string) {
    const db = new DatabaseSync(path)
    this.db = db
    try {
      db.exec('PRAGMA secure_delete = ON')
      const version = db.prepare('PRAGMA user_version').get()?.user_version
      if (version === 0) {
        db.exec(`
          BEGIN IMMEDIATE;
          CREATE TABLE entries (
            id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
            updatedAt INTEGER NOT NULL
          ) STRICT;
          CREATE INDEX entries_recent ON entries(updatedAt DESC);
          CREATE UNIQUE INDEX voice_profile ON entries(kind) WHERE kind = 'voice';
          CREATE VIRTUAL TABLE entries_search USING fts5(title, body, content='entries', content_rowid='rowid');
          INSERT INTO entries_search(entries_search, rank) VALUES ('secure-delete', 1);
          CREATE TRIGGER entries_added AFTER INSERT ON entries BEGIN
            INSERT INTO entries_search(rowid, title, body) VALUES (new.rowid, new.title, new.body);
          END;
          CREATE TRIGGER entries_removed AFTER DELETE ON entries BEGIN
            INSERT INTO entries_search(entries_search, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body);
          END;
          CREATE TRIGGER entries_changed AFTER UPDATE ON entries BEGIN
            INSERT INTO entries_search(entries_search, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body);
            INSERT INTO entries_search(rowid, title, body) VALUES (new.rowid, new.title, new.body);
          END;
          PRAGMA user_version = 1;
          COMMIT;
        `)
      } else if (version !== 1 && version !== 2) throw new Error('Unsupported local library version.')
      if (version !== 2) db.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE knowledge_settings (id INTEGER PRIMARY KEY CHECK(id = 1), instructions TEXT NOT NULL) STRICT;
        PRAGMA user_version = 2;
        COMMIT;
      `)
    } catch (error) {
      db.close()
      throw error
    }
  }

  list(group: LibraryGroup, query: string, kind?: LibraryKind): LibrarySummary[] {
    const scope = group === 'history' ? "e.kind IN ('conversation', 'session')" : "e.kind NOT IN ('conversation', 'session')"
    const filter = kind ? ' AND e.kind = ?' : ''
    const args = kind ? [kind] : []
    const columns = 'e.id, e.kind, e.title, e.updatedAt'
    const tokens = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 10) ?? []
    if (tokens.length) {
      const match = tokens.map(token => `"${token}"*`).join(' AND ')
      return this.db.prepare(`
        SELECT ${columns} FROM entries_search JOIN entries e ON e.rowid = entries_search.rowid
        WHERE entries_search MATCH ? AND ${scope}${filter} ORDER BY bm25(entries_search), e.updatedAt DESC, e.rowid DESC LIMIT 100
      `).all(match, ...args) as unknown as LibrarySummary[]
    }
    if (query.trim()) return []
    return this.db.prepare(`SELECT ${columns} FROM entries e WHERE ${scope}${filter} ORDER BY e.updatedAt DESC, e.rowid DESC LIMIT 100`).all(...args) as unknown as LibrarySummary[]
  }

  references(query: string): LibraryEntry[] {
    const common = new Set(['the', 'and', 'you', 'can', 'what', 'that', 'with', 'about', 'would', 'from', 'this', 'please', 'tell', 'have', 'how', 'when'])
    const tokens = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])]
      .filter(word => !common.has(word)).slice(0, 12)
    if (!tokens.length) return []
    return this.db.prepare(`
      SELECT e.id, e.kind, e.title, e.body, e.updatedAt
      FROM entries_search JOIN entries e ON e.rowid = entries_search.rowid
      WHERE entries_search MATCH ? AND e.kind NOT IN ('conversation', 'session')
      ORDER BY bm25(entries_search, 4, 1),
        e.updatedAt DESC, e.rowid DESC LIMIT 4
    `).all(tokens.map(token => `"${token}"`).join(' OR ')) as unknown as LibraryEntry[]
  }

  answerInstructions(): string {
    const row = this.db.prepare('SELECT instructions FROM knowledge_settings WHERE id = 1').get()
    return typeof row?.instructions === 'string' ? row.instructions : ''
  }

  saveAnswerInstructions(value: string) {
    this.db.prepare(`
      INSERT INTO knowledge_settings (id, instructions) VALUES (1, ?)
      ON CONFLICT(id) DO UPDATE SET instructions = excluded.instructions
    `).run(value)
    return value
  }

  knowledgeForQuestion(query: string, instructions: string) {
    const matching = this.references(query)
    const directed = this.references(instructions)
    const entries = [...new Map([...directed.slice(0, 1), ...matching, ...directed].map(item => [item.id, item])).values()].slice(0, 4)
    if (entries.length) return entries
    return this.db.prepare(`
      SELECT id, kind, title, body, updatedAt
      FROM entries WHERE kind = 'document'
      ORDER BY updatedAt DESC, rowid DESC LIMIT 2
    `).all() as unknown as LibraryEntry[]
  }

  get(id: string): LibraryEntry | undefined {
    return this.db.prepare('SELECT id, kind, title, body, updatedAt FROM entries WHERE id = ?').get(id) as LibraryEntry | undefined
  }

  save(input: LibraryInput, id?: string): LibraryEntry {
    const entry = { ...input, id: id ?? (input.kind === 'voice' ? 'voice-profile' : randomUUID()), updatedAt: Date.now() }
    if (id) {
      const result = this.db.prepare('UPDATE entries SET title = ?, body = ?, updatedAt = ? WHERE id = ? AND kind = ?')
        .run(entry.title, entry.body, entry.updatedAt, entry.id, entry.kind)
      if (!result.changes) throw new Error('Entry no longer exists.')
    } else {
      this.db.prepare(`
        INSERT INTO entries (id, kind, title, body, updatedAt) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET title=excluded.title, body=excluded.body, updatedAt=excluded.updatedAt
      `).run(entry.id, entry.kind, entry.title, entry.body, entry.updatedAt)
    }
    return entry
  }

  records(group: LibraryGroup): Iterable<LibraryEntry> {
    const condition = group === 'history' ? "kind IN ('conversation', 'session')" : "kind NOT IN ('conversation', 'session')"
    return this.db.prepare(`SELECT id, kind, title, body, updatedAt FROM entries WHERE ${condition} ORDER BY updatedAt DESC`).iterate() as unknown as Iterable<LibraryEntry>
  }

  delete(id: string): boolean {
    return this.db.prepare('DELETE FROM entries WHERE id = ?').run(id).changes !== 0
  }

  clear(group: LibraryGroup) {
    this.db.exec(group === 'history'
      ? "DELETE FROM entries WHERE kind IN ('conversation', 'session')"
      : "DELETE FROM entries WHERE kind NOT IN ('conversation', 'session')")
  }

  close() {
    this.db.close()
  }
}
