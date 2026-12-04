import { TestBed } from '@angular/core/testing';
import { ApiConfigService } from './api-config.service';
import { Habit, HabitApiService } from './habit-api.service';
import { HabitOfflineService, OfflineHabitSession } from './habit-offline.service';

describe('HabitOfflineService', () => {
  const originalDate = '2026-12-04';
  const habit: Habit = {
    id: 6, user_id: 13, title: 'Leer', color: '#3880FF', icon: 'book', priority: 'MEDIUM',
    type: 'TIMER', timer_duration: 60, frequency_type: 'DAILY', time_of_day: 'ANY',
    start_date: originalDate, is_active: 1,
  };
  let service: HabitOfflineService;
  let api: jasmine.SpyObj<HabitApiService>;
  let config: jasmine.SpyObj<ApiConfigService>;
  let session: OfflineHabitSession;
  let savedUser: string | null;
  let savedToken: string | null;
  const storageKeys = new Set<string>();

  beforeEach(async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(`${originalDate}T18:00:00Z`));
    savedUser = localStorage.getItem('user');
    savedToken = localStorage.getItem('auth_token');
    localStorage.setItem('user', JSON.stringify({ id: 13 }));
    localStorage.setItem('auth_token', 'test-token');

    api = jasmine.createSpyObj('HabitApiService', ['getTodayHabits', 'getActiveHabits', 'sendHabitChange']);
    config = jasmine.createSpyObj('ApiConfigService', ['getApiUrl']);
    config.getApiUrl.and.resolveTo('https://habits.test/api.php');
    api.getTodayHabits.and.callFake(async view => ({
      date: originalDate, timezone: 'America/Mexico_City', habits: view === 'pending' ? [habit] : [],
    }));
    api.getActiveHabits.and.resolveTo([habit]);
    TestBed.configureTestingModule({ providers: [
      { provide: HabitApiService, useValue: api }, { provide: ApiConfigService, useValue: config },
    ] });
    service = TestBed.inject(HabitOfflineService);
    session = (await service.getSession())!;
    storageKeys.add(session.storageKey);
    localStorage.removeItem(session.storageKey);
    expect(await service.refresh(session)).toBe('ok');
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    for (const key of storageKeys) localStorage.removeItem(key);
    storageKeys.clear();
    if (savedUser === null) localStorage.removeItem('user');
    else localStorage.setItem('user', savedUser);
    if (savedToken === null) localStorage.removeItem('auth_token');
    else localStorage.setItem('auth_token', savedToken);
  });

  it('keeps offline completion, undo and timer progress in order after a failed request', async () => {
    await service.record(session, { action: 'complete', habitId: habit.id, date: originalDate, progressTime: 25 });
    expect(service.view(session).day?.completed[0].progress_time).toBe(25);
    await service.record(session, { action: 'undo', habitId: habit.id, date: originalDate });
    await service.record(session, { action: 'progress', habitId: habit.id, date: originalDate, progressTime: 15 });
    expect(service.view(session).day?.pending[0].progress_time).toBe(15);

    api.sendHabitChange.and.rejectWith(new Error('Network unavailable'));
    expect(await service.refresh(session)).toBe('error');
    expect(service.view(session).queued).toBe(3);

    api.sendHabitChange.calls.reset();
    api.sendHabitChange.and.resolveTo();
    api.getTodayHabits.and.rejectWith(new Error('Refresh unavailable'));
    expect(await service.refresh(session)).toBe('error');
    expect(api.sendHabitChange.calls.allArgs().map(([change]) => change.action)).toEqual(['complete', 'undo', 'progress']);
    expect(service.view(session).queued).toBe(0);
    expect(service.view(session).day?.pending[0].progress_time).toBe(15);
  });

  it('builds the next day from the cached catalog and syncs each change with its original date', async () => {
    await service.record(session, { action: 'complete', habitId: habit.id, date: originalDate });
    const nextDate = '2026-12-05';
    jasmine.clock().mockDate(new Date(`${nextDate}T18:00:00Z`));
    expect(service.view(session).day?.date).toBe(nextDate);
    expect(service.view(session).day?.pending.map(item => item.id)).toEqual([habit.id]);
    await service.record(session, { action: 'progress', habitId: habit.id, date: nextDate, progressTime: 10 });

    expect(await service.refresh(session)).toBe('ok');
    expect(api.sendHabitChange.calls.allArgs().map(([change]) => change.date)).toEqual([originalDate, nextDate]);
  });

  it('keeps a change added while the server snapshot is in flight', async () => {
    api.getActiveHabits.and.callFake(async () => {
      api.getActiveHabits.and.resolveTo([habit]);
      await service.record(session, { action: 'undo', habitId: habit.id, date: originalDate });
      return [habit];
    });

    expect(await service.refresh(session)).toBe('ok');
    expect(api.sendHabitChange.calls.count()).toBe(1);
    expect(service.view(session).queued).toBe(0);
  });

  it('does not send local changes with an offline session or from a different account or server', async () => {
    await service.record(session, { action: 'complete', habitId: habit.id, date: originalDate });
    localStorage.setItem('auth_token', 'offline_session');
    expect(await service.refresh((await service.getSession())!)).toBe('login');

    localStorage.setItem('user', JSON.stringify({ id: 14 }));
    const otherUser = (await service.getSession())!;
    storageKeys.add(otherUser.storageKey);
    expect(service.view(otherUser).queued).toBe(0);

    localStorage.setItem('user', JSON.stringify({ id: 13 }));
    config.getApiUrl.and.resolveTo('https://other.test/api.php');
    const otherServer = (await service.getSession())!;
    storageKeys.add(otherServer.storageKey);
    expect(service.view(otherServer).queued).toBe(0);
    expect(await service.refresh(session)).toBe('login');
    expect(api.sendHabitChange).not.toHaveBeenCalled();
    expect(service.view(session).queued).toBe(1);
  });
});
