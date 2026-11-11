import { Injectable, inject, NgZone } from '@angular/core';
import axios, { AxiosError } from 'axios';
import { ApiConfigService } from './api-config.service';
import { NetworkLoggerService } from './network-logger.service';

export interface BleMetadataPayload {
  device_name: string;
  device_mac: string;
  rssi: number;
  scanned_at: string; // Formato YYYY-MM-DD HH:mm:ss
}

export interface BleSyncResponse {
  id?: number;
  user_id: number;
  device_name: string;
  device_mac: string;
  rssi: number;
  scanned_at: string;
  created_at?: string;
}

export interface ApiResponse<T> {
  status?: number;
  data: T;
  message?: string;
}

@Injectable({
  providedIn: 'root'
})
export class BleSyncService {
  private apiConfig = inject(ApiConfigService);
  private networkLogger = inject(NetworkLoggerService);
  private ngZone = inject(NgZone);

  private readonly STORAGE_QUEUE_KEY = 'ble_offline_queue';

  private readonly client = axios.create({
    headers: { 'Content-Type': 'application/json' },
    timeout: 10000
  });

  constructor() {
    this.client.interceptors.request.use(async (config) => {
      config.baseURL = await this.apiConfig.getApiUrl();
      const token = localStorage.getItem('auth_token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });

    this.client.interceptors.response.use(
      (response) => {
        this.ngZone.run(() => {
          this.networkLogger.addLog({
            method: response.config.method?.toUpperCase() || 'POST',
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
            method: error.config?.method?.toUpperCase() || 'POST',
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

  /**
   * Envía uno o varios registros de metadata BLE al backend PHP.
   * Si la petición falla (offline o error de red), guarda en la cola local.
   * @param metadata Objeto individual o arreglo de metadatas BLE
   * @param autoQueue Si es true, ante fallo de red guarda en cola local
   */
  async sendMetadata(
    metadata: BleMetadataPayload | BleMetadataPayload[],
    autoQueue: boolean = true
  ): Promise<{ success: boolean; data?: any; queued?: boolean; message?: string }> {
    const payload = Array.isArray(metadata) ? metadata : [metadata];

    try {
      const response = await this.client.post<ApiResponse<BleSyncResponse[]>>(
        '?resource=ble_devices',
        { devices: payload }
      );

      return this.ngZone.run(() => ({
        success: true,
        data: response.data.data,
        message: response.data.message || 'Metadata BLE enviada con éxito.'
      }));
    } catch (error: any) {
      if (autoQueue) {
        this.enqueueOffline(payload);
        return this.ngZone.run(() => ({
          success: false,
          queued: true,
          message: 'Sin conexión con el servidor. Los datos se guardaron en la cola local para reintento.'
        }));
      }

      throw error;
    }
  }

  /**
   * Reintenta enviar todos los registros acumulados en la cola offline.
   */
  async syncOfflineQueue(): Promise<{ totalSent: number; remaining: number }> {
    const queue = this.getOfflineQueue();
    if (queue.length === 0) {
      return { totalSent: 0, remaining: 0 };
    }

    try {
      const response = await this.client.post<ApiResponse<BleSyncResponse[]>>(
        '?resource=ble_devices',
        { devices: queue }
      );

      if (response.status === 200 || response.status === 201) {
        const sentCount = queue.length;
        this.clearOfflineQueue();
        return { totalSent: sentCount, remaining: 0 };
      }

      return { totalSent: 0, remaining: queue.length };
    } catch (error) {
      console.warn('Fallo al reintentar la cola offline de BLE:', error);
      return { totalSent: 0, remaining: this.getOfflineQueue().length };
    }
  }

  /**
   * Guarda registros en la cola offline de localStorage.
   */
  private enqueueOffline(items: BleMetadataPayload[]): void {
    try {
      const current = this.getOfflineQueue();
      // Evitar duplicados idénticos en la cola
      const combined = [...current, ...items];
      localStorage.setItem(this.STORAGE_QUEUE_KEY, JSON.stringify(combined));
    } catch (e) {
      console.error('Error al guardar en cola offline:', e);
    }
  }

  /**
   * Obtiene la cola de registros pendientes offline.
   */
  getOfflineQueue(): BleMetadataPayload[] {
    try {
      const raw = localStorage.getItem(this.STORAGE_QUEUE_KEY);
      if (raw) {
        return JSON.parse(raw) as BleMetadataPayload[];
      }
    } catch (e) {
      console.error('Error al leer cola offline:', e);
    }
    return [];
  }

  /**
   * Limpia la cola offline tras sincronización exitosa.
   */
  clearOfflineQueue(): void {
    localStorage.removeItem(this.STORAGE_QUEUE_KEY);
  }

  /**
   * Traduce errores de Axios para visualizarlos de forma comprensible.
   */
  static errorMessage(error: unknown): string {
    if (axios.isAxiosError(error)) {
      const res = error as AxiosError<{ message?: string }>;
      if (res.response?.status === 401) {
        return 'No autorizado. Tu token de sesión es inválido o ha expirado.';
      }
      return res.response?.data?.message ?? res.message ?? 'No se pudo conectar con el servidor backend.';
    }
    return 'Ocurrió un error inesperado al procesar la solicitud.';
  }
}
