import { Injectable, inject, NgZone } from '@angular/core';
import axios, { AxiosError } from 'axios';
import { ApiConfigService } from './api-config.service';
import { NetworkLoggerService } from './network-logger.service';

export type HabitPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type HabitType = 'CHECK' | 'TIMER';
export type FrequencyType = 'DAILY' | 'SPECIFIC_DAYS' | 'ONCE';
export type TimeOfDay = 'MORNING' | 'AFTERNOON' | 'EVENING' | 'ANY';

export interface Habit {
  id: number;
  user_id: number;
  title: string;
  description?: string;
  color: string;
  icon: string;
  priority: HabitPriority;
  type: HabitType;
  timer_duration?: number;
  frequency_type: FrequencyType;
  specific_days?: number[];
  time_of_day: TimeOfDay;
  target_date?: string;
  start_date: string;
  reminder_time?: string;
  is_active: number;
  created_at?: string;
}

export interface HabitPayload {
  user_id: number;
  title: string;
  description?: string;
  color: string;
  icon: string;
  priority: HabitPriority;
  type: HabitType;
  timer_duration?: number;
  frequency_type: FrequencyType;
  specific_days?: number[];
  time_of_day: TimeOfDay;
  target_date?: string;
  start_date?: string;
  reminder_time?: string;
}

export type HabitUpdatePayload = Partial<HabitPayload>;

export interface HabitLog {
  id: number;
  habit_id: number;
  date: string;
  status: 'PENDING' | 'COMPLETED';
  progress_time: number;
  completed_at?: string;
}

// Interfaz para la vista de Hoy (getTodayHabits)
export interface TodayHabitsResponse {
  date: string;
  timezone: string;
  habits: (Habit & { log_id?: number; status?: 'PENDING'|'COMPLETED'; progress_time?: number })[];
}

export interface ApiResponse<T> {
  status?: number;
  data: T;
  message?: string;
}

@Injectable({ providedIn: 'root' })
export class HabitApiService {
  private apiConfig = inject(ApiConfigService);
  private networkLogger = inject(NetworkLoggerService);
  private ngZone = inject(NgZone);

  private readonly client = axios.create({
    headers: { 'Content-Type': 'application/json' }
  });

  constructor() {
    this.client.interceptors.request.use(async (config) => {
      config.baseURL = await this.apiConfig.getApiUrl();
      const token = localStorage.getItem('auth_token');
      if (token) config.headers.Authorization = `Bearer ${token}`;
      return config;
    });

    this.client.interceptors.response.use(
      (response) => {
        this.ngZone.run(() => {
          this.networkLogger.addLog({
            method: response.config.method?.toUpperCase() || 'GET',
            url: `${response.config.baseURL}${response.config.url}`,
            reqHeaders: response.config.headers,
            reqPayload: response.config.data,
            status: response.status,
            resData: response.data,
            isError: false,
            ipTarget: response.config.baseURL || ''
          });
        });
        return response;
      },
      (error) => {
        this.ngZone.run(() => {
          this.networkLogger.addLog({
            method: error.config?.method?.toUpperCase() || 'GET',
            url: `${error.config?.baseURL}${error.config?.url}`,
            reqHeaders: error.config?.headers,
            reqPayload: error.config?.data,
            status: error.response?.status,
            resData: error.response?.data,
            error: error.message,
            isError: true,
            ipTarget: error.config?.baseURL || ''
          });
        });
        return Promise.reject(error);
      }
    );
  }

  // Obtiene el user_id del localStorage
  private getUserId(): number {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      try {
        const user = JSON.parse(userStr);
        return user.id;
      } catch (e) {}
    }
    throw new Error('No hay usuario en sesión');
  }

  // 1. Catálogo activo
  async getActiveHabits(): Promise<Habit[]> {
    const userId = this.getUserId();
    const response = await this.client.get<ApiResponse<Habit[]>>(`?resource=habits&user_id=${userId}`);
    return this.ngZone.run(() => response.data.data);
  }

  // 2. Hábitos de HOY (Pendientes o Completados)
  async getTodayHabits(view: 'pending' | 'completed'): Promise<TodayHabitsResponse> {
    const userId = this.getUserId();
    // Como el backend toma la timezone, opcionalmente se puede pasar o el backend la saca del user
    const response = await this.client.get<ApiResponse<TodayHabitsResponse>>(`?resource=habits&user_id=${userId}&view=${view}`);
    return this.ngZone.run(() => response.data.data);
  }

  // 3. Obtener un hábito específico
  async getHabit(id: number): Promise<Habit> {
    const response = await this.client.get<ApiResponse<Habit>>(`?resource=habits&id=${id}`);
    return this.ngZone.run(() => response.data.data);
  }

  // 4. Crear Hábito
  async createHabit(habit: Omit<HabitPayload, 'user_id'>): Promise<Habit> {
    const payload: HabitPayload = { ...habit, user_id: this.getUserId() };
    const response = await this.client.post<ApiResponse<Habit>>('?resource=habits', payload);
    return this.ngZone.run(() => response.data.data);
  }

  // 5. Editar Hábito
  async updateHabit(id: number, changes: HabitUpdatePayload): Promise<Habit> {
    const response = await this.client.patch<ApiResponse<Habit>>(`?resource=habits&id=${id}`, changes);
    return this.ngZone.run(() => response.data.data);
  }

  // 6. Archivar Hábito
  async archiveHabit(id: number): Promise<void> {
    await this.client.delete(`?resource=habits&id=${id}`);
    return this.ngZone.run(() => {});
  }

  // 7. Completar Hábito
  async markAsCompleted(habit_id: number, progress_time?: number): Promise<void> {
    await this.client.post('?action=complete', { habit_id, progress_time });
    return this.ngZone.run(() => {});
  }

  // 8. Deshacer completado
  async undoCompletion(habit_id: number): Promise<void> {
    await this.client.post('?action=undo', { habit_id });
    return this.ngZone.run(() => {});
  }

  // 9. Guardar progreso de timer (cada ~10s)
  async saveTimerProgress(habit_id: number, progress_time: number): Promise<void> {
    await this.client.post('?action=progress', { habit_id, progress_time });
    return this.ngZone.run(() => {});
  }

  // 10. Estadísticas
  async getStats(days: number = 120): Promise<any> {
    const userId = this.getUserId();
    const response = await this.client.get<ApiResponse<any>>(`?action=stats&user_id=${userId}&days=${days}`);
    return this.ngZone.run(() => response.data.data);
  }

  static errorMessage(error: unknown): string {
    if (axios.isAxiosError(error)) {
      const response = error as AxiosError<{ message?: string }>;
      return response.response?.data?.message ?? 'El servidor no pudo completar la petición.';
    }
    return 'Ocurrió un error inesperado.';
  }
}
