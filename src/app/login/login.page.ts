import { Component, inject, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ModalController } from '@ionic/angular';
import Swal from 'sweetalert2';
import { UserApiService } from '../services/user-api.service';
import { ApiConfigService, ApiConnectionData } from '../services/api-config.service';
import { NetworkLoggerService, NetworkLog } from '../services/network-logger.service';
import { NetworkLoggerModalComponent } from '../components/network-logger-modal/network-logger-modal.component';

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: false
})
export class LoginPage implements OnInit {
  private router = inject(Router);
  private userApi = inject(UserApiService);
  private apiConfig = inject(ApiConfigService);
  private networkLogger = inject(NetworkLoggerService);
  private modalCtrl = inject(ModalController);

  connectionData: ApiConnectionData = {
    protocol: 'http',
    ip: '',
    port: '80'
  };
  
  testingConnection = false;
  lastLog?: NetworkLog; // Mensaje dinámico debajo de password

  credentials = {
    email: '',
    password: ''
  };

  ngOnInit() {
    this.apiConfig.getConnectionData().then(data => {
      this.connectionData = data;
    });

    // Escuchar el último log de red
    this.networkLogger.logs$.subscribe(logs => {
      if (logs.length > 0) {
        this.lastLog = logs[0];
      }
    });
  }

async testConnection() {
  if (!this.connectionData.ip.trim()) {
    Swal.fire({
      title: 'Atención',
      text: 'Ingresa la IP del servidor',
      icon: 'warning',
      heightAuto: false
    });
    return;
  }
  await this.apiConfig.setConnectionData(this.connectionData);
  this.testingConnection = true;
  try {
    const result = await this.userApi.list();
    console.log('userApi.list() respondió:', result);
    Swal.fire({
      icon: 'success',
      title: 'Conexión exitosa',
      text: 'Sí funcionó',
      heightAuto: false
    });
  } catch (err) {
    console.log('userApi.list() falló:', err);
    Swal.fire({
      icon: 'error',
      title: 'No se pudo conectar',
      text: UserApiService.errorMessage(err),
      heightAuto: false
    });
  } finally {
    this.testingConnection = false;
    console.log('Finally ejecutado, testingConnection en false');
  }
}

  async onLogin() {
    if (!this.connectionData.ip.trim()) {
      Swal.fire({
        title: 'Atención',
        text: 'Ingresa la IP del servidor antes de continuar',
        icon: 'warning',
        heightAuto: false
      });
      return;
    }
    await this.apiConfig.setConnectionData(this.connectionData);

    if (!this.credentials.email || !this.credentials.password) {
      Swal.fire({
        title: 'Atención',
        text: 'Por favor, llena todos los campos',
        icon: 'warning',
        heightAuto: false
      });
      return;
    }

    try {
      const login = await this.userApi.login(this.credentials.email, this.credentials.password);
      localStorage.setItem('user', JSON.stringify(login.user));
      localStorage.setItem('auth_token', login.token || 'token-generico');
      await Swal.fire({
        icon: 'success',
        title: 'Welcome!',
        text: `Hello ${login.user.name}`,
        showConfirmButton: false,
        timer: 1500,
        heightAuto: false
      });
      if (login.user.role_id === 1) {
        await this.router.navigate(['/dashboard']);
      } else {
        await this.router.navigate(['/tabs/habitos-hoy']);
      }
    } catch (error) {
      Swal.fire({
        icon: 'error',
        title: 'Sign-in failed',
        text: UserApiService.errorMessage(error),
        background: '#1f2937',
        color: '#fff',
        heightAuto: false
      });
    }
  }

  goToRegister() {
    this.router.navigate(['/register']);
  }

  // Abre el modal simulado de Wireshark
  async openWireshark() {
    const logs = this.networkLogger.getLogs();
    const modal = await this.modalCtrl.create({
      component: NetworkLoggerModalComponent,
      componentProps: { 
        logs: logs,
        title: 'Wireshark App Inspector'
      }
    });
    await modal.present();
  }
}