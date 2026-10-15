import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { TabsPage } from './tabs.page';

const routes: Routes = [
  {
    path: '',
    component: TabsPage,
    children: [
      {
        path: 'habitos-hoy',
        loadChildren: () => import('../habitos-hoy/habitos-hoy-module').then(m => m.HabitosHoyModule)
      },
      {
        path: 'crear-habitos',
        loadChildren: () => import('../crear-habitos/crear-habitos-module').then(m => m.CrearHabitosModule)
      },
      {
        path: 'estadisticas',
        loadChildren: () => import('../estadisticas/estadisticas-module').then(m => m.EstadisticasModule)
      },
      {
        path: 'user-home',
        loadChildren: () => import('../user-home/user-home.module').then(m => m.UserHomePageModule)
      },
      {
        path: '',
        redirectTo: '/tabs/habitos-hoy',
        pathMatch: 'full'
      }
    ]
  },
  {
    path: '',
    redirectTo: '/tabs/habitos-hoy',
    pathMatch: 'full'
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class TabsRoutingModule {}
