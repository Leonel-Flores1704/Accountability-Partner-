import { Injectable, NgZone, inject } from '@angular/core';
import { BleClient, ScanResult } from '@capacitor-community/bluetooth-le';
import { BehaviorSubject, Observable } from 'rxjs';

export interface BleScannedItem {
  deviceId: string;       // En Android representa la dirección MAC
  name: string;           // Nombre del dispositivo o 'Desconocido'
  rssi: number;           // Nivel de señal en dBm
  scannedAt: string;      // Fecha y hora del escaneo (YYYY-MM-DD HH:mm:ss)
  rawDevice?: any;
}

export type BleStatus = 'IDLE' | 'INITIALIZING' | 'SCANNING' | 'CONNECTED' | 'ERROR';

@Injectable({
  providedIn: 'root'
})
export class BleService {
  private ngZone = inject(NgZone);

  private isInitialized = false;
  private scanTimer?: any;

  private devicesMap = new Map<string, BleScannedItem>();
  private devicesSubject = new BehaviorSubject<BleScannedItem[]>([]);
  public devices$: Observable<BleScannedItem[]> = this.devicesSubject.asObservable();

  private isScanningSubject = new BehaviorSubject<boolean>(false);
  public isScanning$: Observable<boolean> = this.isScanningSubject.asObservable();

  private connectedDeviceIdSubject = new BehaviorSubject<string | null>(null);
  public connectedDeviceId$: Observable<string | null> = this.connectedDeviceIdSubject.asObservable();

  /**
   * Inicializa el cliente BLE en Capacitor.
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      await BleClient.initialize({ androidNeverForLocation: false });
      this.isInitialized = true;
    } catch (error: any) {
      console.error('Error al inicializar BleClient:', error);
      throw new Error(this.parseBleError(error, 'No fue posible inicializar el adaptador Bluetooth Low Energy.'));
    }
  }

  /**
   * Verifica si el Bluetooth está encendido. Si está apagado, solicita al usuario encenderlo.
   */
  async ensureBluetoothEnabled(): Promise<boolean> {
    await this.initialize();

    const enabled = await BleClient.isEnabled();
    if (!enabled) {
      try {
        await BleClient.requestEnable();
        return await BleClient.isEnabled();
      } catch (error: any) {
        throw new Error('El Bluetooth está desactivado. Por favor, actívalo para continuar.');
      }
    }
    return true;
  }

  /**
   * Inicia el escaneo de dispositivos BLE cercanos.
   * @param durationSeconds Tiempo en segundos antes de detener el escaneo automáticamente (0 = continuo).
   */
  async startScan(durationSeconds: number = 10): Promise<void> {
    try {
      await this.ensureBluetoothEnabled();

      // Si ya estaba escaneando, detener primero
      if (this.isScanningSubject.value) {
        await this.stopScan();
      }

      this.devicesMap.clear();
      this.devicesSubject.next([]);
      this.isScanningSubject.next(true);

      await BleClient.requestLEScan(
        {},
        (result: ScanResult) => {
          this.ngZone.run(() => {
            this.handleScanResult(result);
          });
        }
      );

      // Temporizador para detener automáticamente el escaneo si durationSeconds > 0
      if (durationSeconds > 0) {
        if (this.scanTimer) clearTimeout(this.scanTimer);
        this.scanTimer = setTimeout(async () => {
          await this.stopScan();
        }, durationSeconds * 1000);
      }
    } catch (error: any) {
      this.isScanningSubject.next(false);
      console.error('Error durante el escaneo BLE:', error);
      throw new Error(this.parseBleError(error, 'Error al iniciar el escaneo BLE.'));
    }
  }

  /**
   * Procesa cada dispositivo recibido en el callback del escáner.
   */
  private handleScanResult(result: ScanResult): void {
    const deviceId = result.device.deviceId;
    const name = result.device.name || (result.localName ? result.localName : 'Dispositivo Desconocido');
    const rssi = result.rssi ?? -100;
    const now = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    const formattedDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

    const item: BleScannedItem = {
      deviceId,
      name,
      rssi,
      scannedAt: formattedDate,
      rawDevice: result.device
    };

    this.devicesMap.set(deviceId, item);
    // Ordenar por señal RSSI (los más cercanos / señal más fuerte primero)
    const list = Array.from(this.devicesMap.values()).sort((a, b) => b.rssi - a.rssi);
    this.devicesSubject.next(list);
  }

  /**
   * Detiene el escaneo activo de dispositivos BLE.
   */
  async stopScan(): Promise<void> {
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
      this.scanTimer = undefined;
    }

    try {
      await BleClient.stopLEScan();
    } catch (e) {
      // Ignorar si ya estaba detenido
    } finally {
      this.ngZone.run(() => {
        this.isScanningSubject.next(false);
      });
    }
  }

  /**
   * Conecta a un dispositivo BLE por su deviceId (MAC).
   */
  async connect(deviceId: string): Promise<void> {
    try {
      await this.ensureBluetoothEnabled();
      if (this.isScanningSubject.value) {
        await this.stopScan();
      }

      await BleClient.connect(deviceId, (disconnectedId) => {
        this.ngZone.run(() => {
          console.warn(`Dispositivo desconectado: ${disconnectedId}`);
          if (this.connectedDeviceIdSubject.value === disconnectedId) {
            this.connectedDeviceIdSubject.next(null);
          }
        });
      });

      this.connectedDeviceIdSubject.next(deviceId);
    } catch (error: any) {
      console.error('Error al conectar con dispositivo BLE:', error);
      throw new Error(this.parseBleError(error, `No fue posible conectar con el dispositivo ${deviceId}.`));
    }
  }

  /**
   * Desconecta del dispositivo conectado actualmente.
   */
  async disconnect(deviceId: string): Promise<void> {
    try {
      await BleClient.disconnect(deviceId);
    } catch (e) {
      console.warn('Error al desconectar:', e);
    } finally {
      this.ngZone.run(() => {
        if (this.connectedDeviceIdSubject.value === deviceId) {
          this.connectedDeviceIdSubject.next(null);
        }
      });
    }
  }

  /**
   * Obtiene la lista actual de dispositivos escaneados.
   */
  getDiscoveredDevices(): BleScannedItem[] {
    return Array.from(this.devicesMap.values());
  }

  /**
   * Convierte excepciones nativas en mensajes amigables y precisos.
   */
  private parseBleError(error: any, fallback: string): string {
    const msg = (error?.message || error?.toString() || '').toLowerCase();

    if (msg.includes('permission') || msg.includes('denied') || msg.includes('location')) {
      return 'Permisos insuficientes. Asegúrate de conceder permisos de Bluetooth y Ubicación cercana a la app.';
    }
    if (msg.includes('disabled') || msg.includes('bluetooth is not turned on') || msg.includes('enable')) {
      return 'El Bluetooth se encuentra apagado. Actívalo en la barra de ajustes de tu teléfono.';
    }
    if (msg.includes('not supported') || msg.includes('unsupported')) {
      return 'Este dispositivo o emulador no cuenta con soporte para Bluetooth Low Energy.';
    }
    if (msg.includes('timeout') || msg.includes('connection failed')) {
      return 'El intento de conexión excedió el tiempo límite o el dispositivo está fuera de alcance.';
    }
    return error?.message || fallback;
  }
}
