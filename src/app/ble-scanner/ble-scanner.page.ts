import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import Swal from 'sweetalert2';
import { BleService, BleScannedItem } from '../services/ble.service';
import { BleSyncService, BleMetadataPayload } from '../services/ble-sync.service';

@Component({
  selector: 'app-ble-scanner',
  templateUrl: './ble-scanner.page.html',
  styleUrls: ['./ble-scanner.page.scss'],
  standalone: false
})
export class BleScannerPage implements OnInit, OnDestroy {
  private bleService = inject(BleService);
  private bleSyncService = inject(BleSyncService);
  private router = inject(Router);

  devices: BleScannedItem[] = [];
  selectedDeviceIds = new Set<string>();

  isScanning = false;
  isSending = false;
  connectedDeviceId: string | null = null;
  offlineCount = 0;

  private subs = new Subscription();

  ngOnInit() {
    this.refreshOfflineCount();

    // Escuchar cambios de dispositivos detectados
    this.subs.add(
      this.bleService.devices$.subscribe(list => {
        this.devices = list;
      })
    );

    // Escuchar estado del escáner
    this.subs.add(
      this.bleService.isScanning$.subscribe(scanning => {
        this.isScanning = scanning;
      })
    );

    // Escuchar dispositivo conectado
    this.subs.add(
      this.bleService.connectedDeviceId$.subscribe(id => {
        this.connectedDeviceId = id;
      })
    );

    // Inicializar BLE al entrar a la pantalla
    this.initializeBle();
  }

  ngOnDestroy() {
    this.subs.unsubscribe();
    this.bleService.stopScan().catch(() => {});
  }

  async initializeBle() {
    try {
      await this.bleService.initialize();
    } catch (err: any) {
      console.warn('BLE Init notice:', err);
    }
  }

  refreshOfflineCount() {
    this.offlineCount = this.bleSyncService.getOfflineQueue().length;
  }

  /**
   * Inicia el escaneo de dispositivos BLE
   */
  async startScan() {
    this.selectedDeviceIds.clear();
    try {
      await this.bleService.startScan(12); // Escanea durante 12 segundos
      Swal.fire({
        icon: 'info',
        title: 'Escaneando BLE',
        text: 'Buscando dispositivos Bluetooth Low Energy cercanos...',
        timer: 1800,
        showConfirmButton: false,
        heightAuto: false
      });
    } catch (error: any) {
      Swal.fire({
        icon: 'error',
        title: 'Atención con Bluetooth',
        text: error?.message || 'No se pudo iniciar el escaneo BLE.',
        heightAuto: false
      });
    }
  }

  /**
   * Detiene el escaneo manual
   */
  async stopScan() {
    await this.bleService.stopScan();
  }

  /**
   * Selección individual para envío múltiple
   */
  toggleSelection(deviceId: string) {
    if (this.selectedDeviceIds.has(deviceId)) {
      this.selectedDeviceIds.delete(deviceId);
    } else {
      this.selectedDeviceIds.add(deviceId);
    }
  }

  selectAll() {
    if (this.selectedDeviceIds.size === this.devices.length) {
      this.selectedDeviceIds.clear();
    } else {
      this.devices.forEach(d => this.selectedDeviceIds.add(d.deviceId));
    }
  }

  /**
   * Conecta o desconecta con un dispositivo BLE
   */
  async toggleConnection(device: BleScannedItem) {
    if (this.connectedDeviceId === device.deviceId) {
      await this.bleService.disconnect(device.deviceId);
      Swal.fire({
        icon: 'info',
        title: 'Desconectado',
        text: `Te has desconectado de ${device.name}`,
        timer: 1500,
        showConfirmButton: false,
        heightAuto: false
      });
    } else {
      try {
        Swal.fire({
          title: 'Conectando...',
          text: `Vinculando con ${device.name}`,
          allowOutsideClick: false,
          didOpen: () => Swal.showLoading(),
          heightAuto: false
        });

        await this.bleService.connect(device.deviceId);
        Swal.close();

        Swal.fire({
          icon: 'success',
          title: 'Conexión Exitosa',
          text: `Conectado al dispositivo ${device.name} (${device.deviceId})`,
          timer: 2000,
          showConfirmButton: false,
          heightAuto: false
        });
      } catch (err: any) {
        Swal.fire({
          icon: 'error',
          title: 'Error de Conexión',
          text: err?.message || 'No se pudo conectar al dispositivo BLE.',
          heightAuto: false
        });
      }
    }
  }

  /**
   * Envía la metadata de un solo dispositivo al presionar su botón "Enviar datos"
   */
  async sendSingleDevice(device: BleScannedItem) {
    const payload: BleMetadataPayload = {
      device_name: device.name,
      device_mac: device.deviceId,
      rssi: device.rssi,
      scanned_at: device.scannedAt
    };

    await this.processSending([payload], `Metadata de "${device.name}" enviada.`);
  }

  /**
   * Envía la metadata de todos los dispositivos seleccionados
   */
  async sendSelectedDevices() {
    if (this.selectedDeviceIds.size === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Sin selección',
        text: 'Selecciona al menos un dispositivo de la lista para enviar.',
        heightAuto: false
      });
      return;
    }

    const payload: BleMetadataPayload[] = this.devices
      .filter(d => this.selectedDeviceIds.has(d.deviceId))
      .map(d => ({
        device_name: d.name,
        device_mac: d.deviceId,
        rssi: d.rssi,
        scanned_at: d.scannedAt
      }));

    await this.processSending(payload, `Se enviaron ${payload.length} dispositivos seleccionados.`);
  }

  /**
   * Envía todos los dispositivos encontrados
   */
  async sendAllDevices() {
    if (this.devices.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Sin dispositivos',
        text: 'No hay dispositivos escaneados para enviar.',
        heightAuto: false
      });
      return;
    }

    const payload: BleMetadataPayload[] = this.devices.map(d => ({
      device_name: d.name,
      device_mac: d.deviceId,
      rssi: d.rssi,
      scanned_at: d.scannedAt
    }));

    await this.processSending(payload, `Se enviaron ${payload.length} dispositivos.`);
  }

  /**
   * Lógica unificada para procesar el envío de metadata al backend
   */
  private async processSending(payload: BleMetadataPayload[], successMsg: string) {
    this.isSending = true;

    Swal.fire({
      title: 'Enviando Metadata',
      text: 'Transmitiendo información BLE al servidor MySQL...',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading(),
      heightAuto: false
    });

    try {
      const result = await this.bleSyncService.sendMetadata(payload, true);
      Swal.close();

      if (result.success) {
        Swal.fire({
          icon: 'success',
          title: 'Guardado en Backend',
          text: successMsg,
          timer: 2000,
          showConfirmButton: false,
          heightAuto: false
        });
      } else if (result.queued) {
        Swal.fire({
          icon: 'warning',
          title: 'Guardado Offline',
          text: 'No se detectó respuesta del servidor. Los datos se guardaron localmente y se sincronizarán al reconectar.',
          heightAuto: false
        });
      }
    } catch (error: any) {
      Swal.fire({
        icon: 'error',
        title: 'Error de Envío',
        text: BleSyncService.errorMessage(error),
        heightAuto: false
      });
    } finally {
      this.isSending = false;
      this.refreshOfflineCount();
    }
  }

  /**
   * Sincronizar cola de datos pendientes offline
   */
  async syncOfflineData() {
    if (this.offlineCount === 0) {
      Swal.fire({
        icon: 'info',
        title: 'Al día',
        text: 'No hay metadata pendiente en la cola offline.',
        heightAuto: false
      });
      return;
    }

    Swal.fire({
      title: 'Sincronizando pendientes...',
      text: `Intentando enviar ${this.offlineCount} registros acumulados...`,
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading(),
      heightAuto: false
    });

    const res = await this.bleSyncService.syncOfflineQueue();
    Swal.close();

    this.refreshOfflineCount();

    if (res.totalSent > 0) {
      Swal.fire({
        icon: 'success',
        title: 'Sincronización Exitosa',
        text: `Se subieron ${res.totalSent} registros que estaban en espera.`,
        heightAuto: false
      });
    } else {
      Swal.fire({
        icon: 'error',
        title: 'Aún sin conexión',
        text: 'No se pudo contactar al servidor. Los datos permanecen guardados en tu celular.',
        heightAuto: false
      });
    }
  }

  /**
   * Helper para el color y etiqueta de la fuerza de señal RSSI
   */
  getRssiStrength(rssi: number): { label: string; class: string; icon: string } {
    if (rssi >= -65) {
      return { label: 'Fuerte', class: 'rssi-strong', icon: 'cellular' };
    } else if (rssi >= -80) {
      return { label: 'Media', class: 'rssi-medium', icon: 'cellular-outline' };
    } else {
      return { label: 'Débil', class: 'rssi-weak', icon: 'warning-outline' };
    }
  }

  goBack() {
    this.router.navigate(['/tabs/user-home']);
  }
}
