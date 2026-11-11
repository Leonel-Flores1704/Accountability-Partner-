import { Injectable } from '@angular/core';
import { inject } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import axios from 'axios';
import { ApiConfigService } from './api-config.service';
import { SqliteService, HabitLogRow, PagedResult } from './sqlite.service';

export interface HabitLogGql {
  id: string;
  habitId: number;
  date: string;
  status: string;
  progressTime: number;
  completedAt: string | null;
}

export interface HabitLogPageGql {
  items: HabitLogGql[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

const GRAPHQL_PORT_KEY = 'graphql_port';
const DEFAULT_GRAPHQL_PORT = '4000';

@Injectable({ providedIn: 'root' })
export class GraphqlApiService {
  private apiConfig = inject(ApiConfigService);
  private sqliteService = inject(SqliteService);

  // ─── URL ───────────────────────────────────────────────────────────────────

  async getGraphqlUrl(): Promise<string> {
    const conn = await this.apiConfig.getConnectionData();
    const { value } = await Preferences.get({ key: GRAPHQL_PORT_KEY });
    const gqlPort = value && value.trim() !== '' ? value.trim() : DEFAULT_GRAPHQL_PORT;
    return `http://${conn.ip}:${gqlPort}/graphql`;
  }

  async getGraphqlPort(): Promise<string> {
    const { value } = await Preferences.get({ key: GRAPHQL_PORT_KEY });
    return value && value.trim() !== '' ? value.trim() : DEFAULT_GRAPHQL_PORT;
  }

  async setGraphqlPort(port: string): Promise<void> {
    await Preferences.set({ key: GRAPHQL_PORT_KEY, value: port.trim() });
  }

  private getToken(): string {
    return localStorage.getItem('auth_token') || '';
  }

  // ─── ping ──────────────────────────────────────────────────────────────────

  async ping(timeoutMs = 3000): Promise<boolean> {
    try {
      const url = await this.getGraphqlUrl();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await axios.post(
        url,
        { query: '{ ping }' },
        { signal: controller.signal as any, timeout: timeoutMs }
      );
      clearTimeout(timer);
      return res.data?.data?.ping === 'pong';
    } catch {
      return false;
    }
  }

  // ─── habitLog ─────────────────────────────────────────────────────────────

  async habitLog(id: number): Promise<HabitLogGql | null> {
    const url = await this.getGraphqlUrl();
    const token = this.getToken();
    const query = `
      query GetHabitLog($id: ID!) {
        habitLog(id: $id) {
          id habitId date status progressTime completedAt
        }
      }
    `;
    const res = await axios.post(
      url,
      { query, variables: { id: String(id) } },
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.data?.errors?.length) throw new Error(res.data.errors[0].message);
    return res.data?.data?.habitLog ?? null;
  }

  // ─── habitLogs ────────────────────────────────────────────────────────────

  async habitLogs(
    page: number,
    pageSize: number,
    habitId?: number,
    status?: string
  ): Promise<HabitLogPageGql> {
    const url = await this.getGraphqlUrl();
    const token = this.getToken();
    const query = `
      query GetHabitLogs($page: Int, $pageSize: Int, $habitId: Int, $status: String) {
        habitLogs(page: $page, pageSize: $pageSize, habitId: $habitId, status: $status) {
          items { id habitId date status progressTime completedAt }
          total page pageSize totalPages
        }
      }
    `;
    const res = await axios.post(
      url,
      { query, variables: { page, pageSize, habitId: habitId ?? null, status: status ?? null } },
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.data?.errors?.length) throw new Error(res.data.errors[0].message);
    return res.data.data.habitLogs;
  }

  // ─── Sync habit_logs a SQLite ──────────────────────────────────────────────

  async syncHabitLogs(
    onProgress?: (page: number, totalPages: number, synced: number) => void
  ): Promise<{ synced: number; total: number }> {
    const SYNC_PAGE_SIZE = 100;
    let page = 1;
    let totalPages = 1;
    let synced = 0;

    do {
      const result = await this.habitLogs(page, SYNC_PAGE_SIZE);
      totalPages = result.totalPages;

      const rows: HabitLogRow[] = result.items.map(item => ({
        id: parseInt(item.id, 10),
        habit_id: item.habitId,
        date: item.date,
        status: item.status,
        progress_time: item.progressTime,
        completed_at: item.completedAt,
      }));

      await this.sqliteService.upsertHabitLogs(rows);
      synced += rows.length;

      onProgress?.(page, totalPages, synced);
      page++;
    } while (page <= totalPages);

    return { synced, total: synced };
  }
}

