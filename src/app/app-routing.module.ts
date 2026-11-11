import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';
import { authGuard, noAuthGuard } from './guards/auth.guard';
const routes: Routes = [
  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full'
  },
  {
    path: 'login',
    loadChildren: () => import('./login/login.module').then(m => m.LoginPageModule),
    canActivate: [noAuthGuard]   //"no auth" = para gente sin sesión
  },
  {
    path: 'tabs',
    loadChildren: () => import('./tabs/tabs.module').then(m => m.TabsModule),
    canActivate: [authGuard]
  },
  {
    path: 'dashboard',
    loadChildren: () => import('./dashboard/dashboard.module').then(m => m.DashboardPageModule),
    canActivate: [authGuard] // Requiere sesión para acceder a esta ruta
  },
  {
    path: 'register',
    loadChildren: () => import('./register/register.module').then(m => m.RegisterPageModule)
  },

  {
    path: 'data-sources',
    loadChildren: () => import('./data-sources/data-sources.module').then( m => m.DataSourcesPageModule)
  },
  {
    path: 'ble-scanner',
    loadChildren: () => import('./ble-scanner/ble-scanner.module').then(m => m.BleScannerPageModule),
    canActivate: [authGuard]
  },
  {
    path: 'registros',
    loadChildren: () => import('./registros/registros.module').then(m => m.RegistrosModule),
    canActivate: [authGuard]
  },
  {
    path: '**',
    redirectTo: 'login'
  }
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules })],
  exports: [RouterModule]
})
export class AppRoutingModule {}
