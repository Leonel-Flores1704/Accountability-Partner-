import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

export const authGuard: CanActivateFn = () => {
  const router = inject(Router);
  const token = localStorage.getItem('auth_token');

  if (token) {
    return true; // ya hay sesión guardada, deja pasar
  }

  router.navigateByUrl('/login', { replaceUrl: true });
  return false;
};

export const noAuthGuard: CanActivateFn = () => {
  const router = inject(Router);
  const token = localStorage.getItem('auth_token');

  if (token) {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      try {
        const user = JSON.parse(userStr);
        if (user.role_id === 1) {
          router.navigateByUrl('/dashboard', { replaceUrl: true });
          return false;
        }
      } catch (e) {}
    }
    // Si es usuario normal (role_id 2) o no se pudo leer, va a hábitos
    router.navigateByUrl('/tabs/habitos-hoy', { replaceUrl: true });
    return false;
  }

  return true;
};