import { Injectable, inject, NgZone } from '@angular/core';
import axios, { AxiosError } from 'axios';
import { ApiConfigService } from './api-config.service';
import { NetworkLoggerService } from './network-logger.service';

// 1. Interfaz actualizada para coincidir exactamente base de datos appmovil
export interface User {
  id: number;
  name: string;
  email: string;
  role_id: number; 
  avatar_url?: string;
  timezone?: string;
  gender?: 'Masculino' | 'Femenino' | null;
  created_at?: string;
}

// 2. Interfaz para crear/actualizar (Payload)
export interface UserPayload {
  name: string;
  email: string;
  password?: string;
  role_id: number;
  avatar_url?: string;
  timezone?: string;
  gender?: 'Masculino' | 'Femenino' | null;
}

export type UserUpdatePayload = Partial<UserPayload>;

export interface LoginResult {
  user: User;
  token?: string; 
}

export interface ApiResponse<T> {
  status?: number;
  data: T;
  message?: string;
}

@Injectable({ providedIn: 'root' })
export class UserApiService {
  private apiConfig = inject(ApiConfigService);
  private networkLogger = inject(NetworkLoggerService);
  private ngZone = inject(NgZone);

  private readonly client = axios.create({// Configuración de la instancia de Axios, sin baseURL fija: se resuelve por petición en el interceptor
    headers: { 'Content-Type': 'application/json' }
  });// luego se va a aysnc login

  constructor() {
    this.client.interceptors.request.use(async (config) => {
      config.baseURL = await this.apiConfig.getApiUrl(); // <-- lee la IP guardada en cada petición
      const token = localStorage.getItem('auth_token');
      if (token) config.headers.Authorization = `Bearer ${token}`;
      return config;
    });

    this.client.interceptors.response.use(
      (response) => {
        const authRequest = this.isAuthRequest(response.config.url);
        this.ngZone.run(() => {
          this.networkLogger.addLog({
            method: response.config.method?.toUpperCase() || 'GET',
            url: `${response.config.baseURL}${response.config.url}`,
            reqHeaders: authRequest ? undefined : response.config.headers,
            reqPayload: authRequest ? undefined : response.config.data,
            status: response.status,
            resData: authRequest ? undefined : response.data,
            isError: false,
            ipTarget: response.config.baseURL || ''
          });
        });
        return response;
      },
      (error) => {
        const authRequest = this.isAuthRequest(error.config?.url);
        this.ngZone.run(() => {
          this.networkLogger.addLog({
            method: error.config?.method?.toUpperCase() || 'GET',
            url: `${error.config?.baseURL}${error.config?.url}`,
            reqHeaders: authRequest ? undefined : error.config?.headers,
            reqPayload: authRequest ? undefined : error.config?.data,
            status: error.response?.status,
            resData: error.response?.data,
            error: error.message,
            isError: true,
            ipTarget: error.config?.baseURL || ''
          }, !authRequest);
        });
        return Promise.reject(error);
      }
    );
  }
// el post y si conicide con el email y pass del body y se va a api.php para verficiar el metodo y la accion
  private isAuthRequest(url?: string): boolean {
    return url === '?action=login' || url === '?action=register';
  }

  async login(email: string, password: string): Promise<LoginResult> {
    const response = await this.client.post<ApiResponse<LoginResult>>('?action=login', { email, password });
    return this.ngZone.run(() => response.data.data);
  }

  async register(name: string, email: string, password: string, timezone?: string): Promise<LoginResult> {
    const response = await this.client.post<ApiResponse<User>>('?action=register', {
      name,
      email,
      password,
      timezone
    }, { timeout: 10000 });
    return this.ngZone.run(() => ({ user: response.data.data }));
  }

  async list(): Promise<User[]> {
    const response = await this.client.get<ApiResponse<User[]>>('?resource=users');
    return this.ngZone.run(() => response.data.data);
  }

  async get(id: number): Promise<User> {
    const response = await this.client.get<ApiResponse<User>>(`?resource=users&id=${id}`);
    return this.ngZone.run(() => response.data.data);
  }

  async create(user: UserPayload): Promise<User> {
    const response = await this.client.post<ApiResponse<User>>('?resource=users', user);
    return this.ngZone.run(() => response.data.data);
  }

  async replace(id: number, user: UserPayload): Promise<User> {
    const response = await this.client.put<ApiResponse<User>>(`?resource=users&id=${id}`, user);
    return this.ngZone.run(() => response.data.data);
  }

  async update(id: number, changes: UserUpdatePayload): Promise<User> {
    const response = await this.client.patch<ApiResponse<User>>(`?resource=users&id=${id}`, changes);
    return this.ngZone.run(() => response.data.data);
  }

  async delete(id: number): Promise<void> {
    await this.client.delete(`?resource=users&id=${id}`);
    return this.ngZone.run(() => {});
  }

  /**
   * Sube la imagen de avatar al backend como base64.
   * @param userId ID del usuario
   * @param base64DataUrl DataUrl completo (data:image/jpeg;base64,...)
   * @returns El usuario actualizado con la nueva avatar_url
   */
  async uploadAvatar(userId: number, base64DataUrl: string): Promise<User> {
    const response = await this.client.post<ApiResponse<User>>(
      '?action=upload_avatar',
      { user_id: userId, image: base64DataUrl }
    );
    return this.ngZone.run(() => response.data.data);
  }

  static errorMessage(error: unknown): string {
    if (axios.isAxiosError(error)) {
      const response = error as AxiosError<{ message?: string }>;
      return response.response?.data?.message ?? 'The server could not complete the request.';
    }
    return 'An unexpected error occurred.';
  }
}
