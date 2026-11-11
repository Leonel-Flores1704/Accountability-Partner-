import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { CapacitorSQLite, SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';

export interface HabitLogRow {
  id: number;
  habit_id: number;
  date: string;
  status: string;
  progress_time: number;
  completed_at: string | null;
}

export interface UserCacheRow {
  id: number;
  email: string;
  name: string;
  role_id: number;
  password_hash: string;
  salt: string;
  avatar_url: string | null;
  cached_at: number;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

const DB_NAME = 'appmobile.db';

@Injectable({ providedIn: 'root' })
export class SqliteService {
  private sqliteConnection: SQLiteConnection = new SQLiteConnection(CapacitorSQLite);
  private db: SQLiteDBConnection | null = null;
  private initialized = false;

  async initDB(): Promise<void> {
    if (this.initialized && this.db) return;

    const consistency = await this.sqliteConnection.checkConnectionsConsistency();
    const isConn = (await this.sqliteConnection.isConnection(DB_NAME, false)).result;

    if (consistency.result && isConn) {
      this.db = await this.sqliteConnection.retrieveConnection(DB_NAME, false);
    } else {
      this.db = await this.sqliteConnection.createConnection(
        DB_NAME, false, 'no-encryption', 1, false
      );
    }

    await this.db.open();

    // Crear tablas si no existen
    await this.db.execute(`
      CREATE TABLE IF NOT EXISTS habit_logs (
        id INTEGER PRIMARY KEY,
        habit_id INTEGER NOT NULL,
        date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        progress_time INTEGER NOT NULL DEFAULT 0,
        completed_at TEXT
      );
    `);

    await this.db.execute(`
      CREATE TABLE IF NOT EXISTS users_cache (
        id INTEGER PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        role_id INTEGER NOT NULL DEFAULT 2,
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        avatar_url TEXT,
        cached_at INTEGER NOT NULL
      );
    `);

    this.initialized = true;
  }

  // ─── HabitLogs ────────────────────────────────────────────────────────────

  async upsertHabitLogs(logs: HabitLogRow[]): Promise<void> {
    if (!this.db) await this.initDB();
    if (logs.length === 0) return;

    await this.db!.beginTransaction();
    try {
      for (const log of logs) {
        await this.db!.run(
          `INSERT OR REPLACE INTO habit_logs (id, habit_id, date, status, progress_time, completed_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [log.id, log.habit_id, log.date, log.status, log.progress_time, log.completed_at ?? null]
        );
      }
      await this.db!.commitTransaction();
    } catch (err) {
      await this.db!.rollbackTransaction();
      throw err;
    }
  }

  async getHabitLogs(
    page: number,
    pageSize: number,
    habitId?: number,
    status?: string
  ): Promise<PagedResult<HabitLogRow>> {
    if (!this.db) await this.initDB();

    const conditions: string[] = [];
    const params: any[] = [];

    if (habitId != null) { conditions.push('habit_id = ?'); params.push(habitId); }
    if (status && status !== '') { conditions.push('status = ?'); params.push(status); }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';
    const offset = (page - 1) * pageSize;

    const countRes = await this.db!.query(
      `SELECT COUNT(*) AS total FROM habit_logs ${where}`,
      params
    );
    const total: number = countRes.values?.[0]?.total ?? 0;

    const dataRes = await this.db!.query(
      `SELECT * FROM habit_logs ${where} ORDER BY date DESC, id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    const items: HabitLogRow[] = (dataRes.values ?? []).map((r: any) => ({
      id: r.id,
      habit_id: r.habit_id,
      date: r.date,
      status: r.status,
      progress_time: r.progress_time,
      completed_at: r.completed_at ?? null,
    }));

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  // ─── Users Cache ──────────────────────────────────────────────────────────

  async saveUserCache(
    user: { id: number; email: string; name: string; role_id: number; avatar_url?: string },
    passwordHash: string,
    salt: string
  ): Promise<void> {
    if (!this.db) await this.initDB();
    await this.db!.run(
      `INSERT OR REPLACE INTO users_cache (id, email, name, role_id, password_hash, salt, avatar_url, cached_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [user.id, user.email, user.name, user.role_id, passwordHash, salt, user.avatar_url ?? null, Date.now()]
    );
  }

  async findUserByEmail(email: string): Promise<UserCacheRow | null> {
    if (!this.db) await this.initDB();
    const res = await this.db!.query(
      'SELECT * FROM users_cache WHERE email = ? LIMIT 1',
      [email]
    );
    if (!res.values || res.values.length === 0) return null;
    const r = res.values[0];
    return {
      id: r.id,
      email: r.email,
      name: r.name,
      role_id: r.role_id,
      password_hash: r.password_hash,
      salt: r.salt,
      avatar_url: r.avatar_url ?? null,
      cached_at: r.cached_at,
    };
  }

  async closeDB(): Promise<void> {
    if (this.db) {
      await this.db.close();
      await this.sqliteConnection.closeConnection(DB_NAME, false);
      this.db = null;
      this.initialized = false;
    }
  }
}

