import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

function getSessionRole(): number | undefined {
  const token = localStorage.getItem('auth_token');
  const storedUser = localStorage.getItem('user');
  if (!token || !storedUser) return;

  try {
    const user = JSON.parse(storedUser);
    const id = Number(user?.id);
    if (!Number.isSafeInteger(id) || id < 1) return;
    const role = Number(user.role_id);
    return role === 1 || role === 2 ? role : undefined;
  } catch {
    return undefined;
  }
}

export const authGuard: CanActivateFn = () => {
  const router = inject(Router);
  return getSessionRole() !== undefined || router.parseUrl('/login');
};

export const noAuthGuard: CanActivateFn = () => {
  const router = inject(Router);
  const role = getSessionRole();
  return role === undefined || router.parseUrl(role === 1 ? '/dashboard' : '/tabs/habitos-hoy');
};
