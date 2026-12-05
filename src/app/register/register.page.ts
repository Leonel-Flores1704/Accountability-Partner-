import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { isAxiosError } from 'axios';
import { UserApiService } from '../services/user-api.service';

@Component({
  selector: 'app-register',
  templateUrl: './register.html',
  styleUrls: ['./register.page.scss'],
  standalone: false
})
export class RegisterPage {
  private router = inject(Router);
  private userApi = inject(UserApiService);

  readonly errorMessage = signal('');
  readonly submitting = signal(false);

  credentials = {
    name: '',
    email: '',
    password: ''
  };

  async onRegister() {
    if (this.submitting()) return;

    const name = this.credentials.name.trim();
    const email = this.credentials.email.trim();
    const { password } = this.credentials;
    this.errorMessage.set('');
    if (!name || !email || !password) {
      this.errorMessage.set('Completa todos los campos.');
      return;
    }

    this.submitting.set(true);
    try {
      await this.userApi.register(name, email, password);
      this.credentials.password = '';
      await this.router.navigate(['/login'], {
        replaceUrl: true,
        queryParams: { registered: '1' },
      });
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      switch (status) {
        case 409:
          this.errorMessage.set('Ese correo ya está registrado. Usa otro correo o vuelve a iniciar sesión.');
          break;
        case 422:
          this.errorMessage.set('Verifica el nombre, el correo y que la contraseña tenga al menos 8 caracteres.');
          break;
        default:
          this.errorMessage.set('No se pudo completar el registro. Revisa la conexión con el servidor e inténtalo de nuevo.');
      }
    } finally {
      this.submitting.set(false);
    }
  }
}
