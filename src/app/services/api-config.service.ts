import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

export interface ApiConnectionData {
  protocol: string;
  ip: string;
  port: string;
}

@Injectable({ providedIn: 'root' })
export class ApiConfigService {
  private readonly STORAGE_KEY = 'api_connection_data';
  
  // Valores por defecto
  private readonly DEFAULT_DATA: ApiConnectionData = {
    protocol: 'http',
    ip: '192.168.1.5',
    port: '80'
  };

  private readonly API_PATH = '/appmovil-backend/api.php';

  async getConnectionData(): Promise<ApiConnectionData> {
    const { value } = await Preferences.get({ key: this.STORAGE_KEY });
    if (value) {
      try {
        return JSON.parse(value) as ApiConnectionData;
      } catch (e) { }
    }
    return this.DEFAULT_DATA;
  }

  async setConnectionData(data: ApiConnectionData): Promise<void> {
    // Sanitizar un poco
    const cleanData = {
      protocol: data.protocol.replace(/:\/\//, '').trim(),
      ip: data.ip.trim(),
      port: data.port.trim()
    };
    await Preferences.set({
      key: this.STORAGE_KEY,
      value: JSON.stringify(cleanData)
    });
  }

  async getApiUrl(): Promise<string> {
    const data = await this.getConnectionData();
    const portStr = data.port ? `:${data.port}` : '';
    return `${data.protocol}://${data.ip}${portStr}${this.API_PATH}`;
  }
}