import { Injectable, inject } from '@angular/core';
import axios from 'axios';
import { ApiConfigService } from './api-config.service';
import { Habit, HabitApiService, HabitChange, HabitSyncSession, TodayHabitsResponse } from './habit-api.service';

type DailyHabit = TodayHabitsResponse['habits'][number];

interface HabitDay {
  date: string;
  timezone: string;
  pending: DailyHabit[];
  completed: DailyHabit[];
}

interface QueuedChange extends HabitChange {
  id: number;
}

interface HabitStorage {
  day?: HabitDay;
  catalog?: Habit[];
  queue: QueuedChange[];
  nextId: number;
}

export interface OfflineHabitSession extends HabitSyncSession {
  storageKey: string;
}

export interface OfflineHabitView {
  day?: HabitDay;
  currentDay: boolean;
  queued: number;
}

type SyncResult = 'ok' | 'login' | 'error';

@Injectable({ providedIn: 'root' })
export class HabitOfflineService {
  private readonly api = inject(HabitApiService);
  private readonly config = inject(ApiConfigService);
  private readonly refreshing = new Map<string, Promise<SyncResult>>();

  async getSession(): Promise<OfflineHabitSession | undefined> {
    const apiUrl = await this.config.getApiUrl();
    const storedUser = localStorage.getItem('user');
    const token = localStorage.getItem('auth_token');
    if (!storedUser || !token) return;

    const user = JSON.parse(storedUser);
    const userId = Number(user?.id);
    if (!Number.isSafeInteger(userId) || userId < 1) return;

    const scope = JSON.stringify([apiUrl, userId]);
    return { apiUrl, userId, token, storageKey: `habits_offline_v1:${scope}` };
  }

  view(session: OfflineHabitSession): OfflineHabitView {
    const data = this.read(session);
    const day = this.resolveDay(data);
    return {
      day: data.queue.reduce((snapshot, change) => this.applyChange(snapshot, change), day),
      currentDay: !!day && day.date === this.dateInTimezone(day.timezone),
      queued: data.queue.length,
    };
  }

  async record(session: OfflineHabitSession, change: HabitChange): Promise<void> {
    const current = await this.getSession();
    if (current?.storageKey !== session.storageKey) throw new Error('La sesión cambió.');

    const data = this.read(session);
    data.queue.push({ ...change, id: data.nextId++ });
    this.write(session, data);
  }

  refresh(session: OfflineHabitSession): Promise<SyncResult> {
    const existing = this.refreshing.get(session.storageKey);
    if (existing) return existing;

    const task = this.syncAndLoad(session).finally(() => this.refreshing.delete(session.storageKey));
    this.refreshing.set(session.storageKey, task);
    return task;
  }

  private async syncAndLoad(session: OfflineHabitSession): Promise<SyncResult> {
    if (session.token === 'offline_session') return 'login';

    try {
      let data: HabitStorage;
      do {
        const current = await this.getSession();
        if (current?.storageKey !== session.storageKey || current.token !== session.token) return 'login';

        data = this.read(session);
        const [change] = data.queue;
        if (change) {
          await this.api.sendHabitChange(change, session);
          data = this.read(session);
          data.day = this.applyChange(this.resolveDay(data), change);
          data.queue = data.queue.filter(entry => entry.id !== change.id);
        } else {
          const [pending, completed, catalog] = await Promise.all([
            this.api.getTodayHabits('pending', session),
            this.api.getTodayHabits('completed', session),
            this.api.getActiveHabits(session),
          ]);

          // Las dos consultas pueden cruzar el cambio de día.
          if (pending.date !== completed.date || pending.timezone !== completed.timezone) return 'error';

          data = this.read(session);
          data.day = { date: pending.date, timezone: pending.timezone, pending: pending.habits, completed: completed.habits };
          data.catalog = catalog;
        }
        this.write(session, data);
        if (!change && data.queue.length === 0) return 'ok';
      } while (true);
    } catch (error) {
      return axios.isAxiosError(error) && error.response?.status === 401 ? 'login' : 'error';
    }
  }

  private resolveDay({ day, catalog }: HabitStorage): HabitDay | undefined {
    if (!day || !catalog) return day;
    const date = this.dateInTimezone(day.timezone);
    if (date <= day.date) return day;

    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const pending = catalog.filter(habit => {
      if (habit.frequency_type === 'ONCE') return habit.target_date === date;
      if (date < habit.start_date) return false;
      return habit.frequency_type === 'DAILY' || !!habit.specific_days?.includes(weekday);
    });

    return { date, timezone: day.timezone, pending, completed: [] };
  }

  private applyChange(day: HabitDay | undefined, change: HabitChange): HabitDay | undefined {
    if (!day || day.date !== change.date) return day;

    const habit = day.pending.find(item => item.id === change.habitId)
      ?? day.completed.find(item => item.id === change.habitId);
    if (!habit) return day;

    if (change.action === 'progress') {
      return {
        ...day,
        pending: day.pending.map(item => item.id === habit.id
          ? { ...item, progress_time: change.progressTime }
          : item),
      };
    }

    const pending = day.pending.filter(item => item.id !== habit.id);
    const completed = day.completed.filter(item => item.id !== habit.id);
    if (change.action === 'complete') {
      const progress = change.progressTime ?? (habit.type === 'TIMER' ? habit.timer_duration : 0);
      completed.unshift({ ...habit, status: 'COMPLETED', progress_time: progress });
    } else {
      pending.unshift({ ...habit, status: 'PENDING', progress_time: 0 });
    }

    return { ...day, pending, completed };
  }

  private dateInTimezone(timeZone: string): string {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date());
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
  }

  private read(session: OfflineHabitSession): HabitStorage {
    const stored = localStorage.getItem(session.storageKey);
    return stored ? JSON.parse(stored) : { queue: [], nextId: 1 };
  }

  private write(session: OfflineHabitSession, data: HabitStorage): void {
    localStorage.setItem(session.storageKey, JSON.stringify(data));
  }
}
