import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { provideRouter, Router, RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { authGuard, noAuthGuard } from '../guards/auth.guard';
import { UserApiService } from '../services/user-api.service';
import { RegisterPage } from './register.page';

@Component({ template: '' })
class TestPage {}

describe('RegisterPage', () => {
  let fixture: ComponentFixture<RegisterPage>;
  let api: jasmine.SpyObj<UserApiService>;
  let router: Router;
  const sessions = new Map<string, string | null>();

  beforeEach(() => {
    for (const key of ['user', 'auth_token']) {
      sessions.set(key, localStorage.getItem(key));
      localStorage.removeItem(key);
    }
    api = jasmine.createSpyObj('UserApiService', ['register']);
    TestBed.configureTestingModule({
      declarations: [RegisterPage],
      imports: [FormsModule, RouterModule, IonicModule.forRoot()],
      providers: [
        provideRouter([
          { path: 'login', component: TestPage, canActivate: [noAuthGuard] },
          { path: 'tabs/habitos-hoy', component: TestPage, canActivate: [authGuard] },
          { path: 'dashboard', component: TestPage, canActivate: [authGuard] },
        ]),
        { provide: UserApiService, useValue: api },
      ],
    });
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(RegisterPage);
    fixture.componentInstance.credentials = { name: 'Usuario de prueba', email: 'registro@example.test', password: 'abc12345' };
    fixture.detectChanges();
  });

  afterEach(() => {
    for (const [key, value] of sessions) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
  });

  it('keeps the form visible and explains a duplicate email', async () => {
    api.register.and.rejectWith(Object.assign(new Error(), { isAxiosError: true, response: { status: 409 } }));
    await fixture.componentInstance.onRegister();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('correo ya está registrado');
    expect(fixture.nativeElement.querySelector('form')).toBeTruthy();
    expect(fixture.componentInstance.submitting()).toBeFalse();
  });

  it('opens sign-in after registering with a stale local session', async () => {
    localStorage.setItem('user', 'undefined');
    localStorage.setItem('auth_token', 'stale-token');

    await fixture.componentInstance.onRegister();

    expect(api.register).toHaveBeenCalledOnceWith('Usuario de prueba', 'registro@example.test', 'abc12345');
    expect(router.url).toBe('/login?registered=1');
    expect(fixture.componentInstance.credentials.password).toBe('');
  });

  it('redirects invalid sessions and preserves access for a valid offline session', async () => {
    localStorage.setItem('auth_token', 'offline_session');
    localStorage.setItem('user', 'undefined');
    await router.navigateByUrl('/tabs/habitos-hoy');
    expect(router.url).toBe('/login');

    localStorage.setItem('user', JSON.stringify({ id: 8, role_id: 2 }));
    await router.navigateByUrl('/tabs/habitos-hoy');
    expect(router.url).toBe('/tabs/habitos-hoy');
  });
});
