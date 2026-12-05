import { Component, inject, OnInit, NgZone } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { ModalController, NavController } from '@ionic/angular';
import Swal from 'sweetalert2';
import { UserApiService } from '../services/user-api.service';
import { ApiConfigService, ApiConnectionData } from '../services/api-config.service';
import { NetworkLoggerService, NetworkLog } from '../services/network-logger.service';
import { NetworkLoggerModalComponent } from '../components/network-logger-modal/network-logger-modal.component';
import { SqliteService } from '../services/sqlite.service';

// ─── Helpers de hash con Web Crypto ──────────────────────────────────────────
async function generateSalt(): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(salt: string, password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(salt + password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

async function verifyPassword(salt: string, storedHash: string, password: string): Promise<boolean> {
  const hash = await hashPassword(salt, password);
  return hash === storedHash;
}
// ─────────────────────────────────────────────────────────────────────────────

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: false
})
export class LoginPage implements OnInit {
  private router = inject(Router);
  private navCtrl = inject(NavController);
  private ngZone = inject(NgZone);
  private userApi = inject(UserApiService);
  private apiConfig = inject(ApiConfigService);
  private networkLogger = inject(NetworkLoggerService);
  private modalCtrl = inject(ModalController);
  private sqliteService = inject(SqliteService);

  readonly registered = toSignal(inject(ActivatedRoute).queryParamMap.pipe(
    map(params => params.get('registered') === '1')
  ), { initialValue: false });

  connectionData: ApiConnectionData = {
    protocol: 'http',
    ip: '',
    port: '80'
  };
  
  testingConnection = false;
  showPasswordHelp = false;
  lastLog?: NetworkLog;

  credentials = {
    email: '',
    password: ''
  };

  ngOnInit() {
    this.apiConfig.getConnectionData().then(data => {
      this.connectionData = data;
    });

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

    // ── Intento online ────────────────────────────────────────────────────
    try {
      const login = await this.userApi.login(this.credentials.email, this.credentials.password);
      localStorage.setItem('user', JSON.stringify(login.user));
      const authToken = login.token || 'auth_token_active';
      localStorage.setItem('auth_token', authToken);

      // Guardar en caché SQLite (con hash+salt via Web Crypto)
      try {
        await this.sqliteService.initDB();
        const salt = await generateSalt();
        const hash = await hashPassword(salt, this.credentials.password);
        await this.sqliteService.saveUserCache(login.user, hash, salt);
      } catch (cacheErr) {
        console.warn('No se pudo guardar en caché SQLite:', cacheErr);
      }

      await Swal.fire({
        icon: 'success',
        title: 'Welcome!',
        text: `Hello ${login.user.name}`,
        showConfirmButton: false,
        timer: 1500,
        heightAuto: false
      });

      const targetUrl = Number(login.user.role_id) === 1 ? '/dashboard' : '/tabs/habitos-hoy';
      await this.ngZone.run(async () => {
        await this.navCtrl.navigateRoot(targetUrl);
      });
      return;
    } catch (error: any) {
      // Si es error de red (no de credenciales), intentar offline
      const isNetworkError =
        error?.code === 'ERR_NETWORK' ||
        error?.message?.toLowerCase().includes('network') ||
        error?.message?.toLowerCase().includes('timeout') ||
        !error?.response;

      if (!isNetworkError) {
        // Error de credenciales del servidor → mostrar error normal
        Swal.fire({
          icon: 'error',
          title: 'Sign-in failed',
          text: UserApiService.errorMessage(error),
          heightAuto: false
        });
        return;
      }

      // ── Fallback offline ────────────────────────────────────────────────
      try {
        await this.sqliteService.initDB();
        const cached = await this.sqliteService.findUserByEmail(this.credentials.email);

        if (!cached) {
          Swal.fire({
            icon: 'error',
            title: 'Sin conexión',
            text: 'No hay conexión con el servidor y este usuario no tiene sesión guardada en este dispositivo.',
            heightAuto: false
          });
          return;
        }

        const valid = await verifyPassword(cached.salt, cached.password_hash, this.credentials.password);
        if (!valid) {
          Swal.fire({
            icon: 'error',
            title: 'Contraseña incorrecta',
            text: 'Las credenciales no coinciden con la sesión guardada en este dispositivo.',
            heightAuto: false
          });
          return;
        }

        // Login offline exitoso
        const offlineUser = {
          id: cached.id,
          email: cached.email,
          name: cached.name,
          role_id: cached.role_id,
          avatar_url: cached.avatar_url,
        };
        localStorage.setItem('user', JSON.stringify(offlineUser));
        localStorage.setItem('auth_token', 'offline_session');

        await Swal.fire({
          icon: 'info',
          title: 'Modo sin conexión',
          text: `Bienvenido ${cached.name}. Estás en modo OFFLINE (datos locales).`,
          timer: 2000,
          showConfirmButton: false,
          heightAuto: false
        });

        const targetUrl = Number(cached.role_id) === 1 ? '/dashboard' : '/tabs/habitos-hoy';
        await this.ngZone.run(async () => {
          await this.navCtrl.navigateRoot(targetUrl);
        });
      } catch (offlineErr) {
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: 'No se pudo acceder al almacenamiento local. Verifica la conexión.',
          heightAuto: false
        });
      }
    }
  }

  goToRegister() {
    this.router.navigate(['/register']);
  }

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
