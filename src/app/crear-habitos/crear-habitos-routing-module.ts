import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { CrearHabitosComponent } from './crear-habitos.component';

const routes: Routes = [
  { path: '', component: CrearHabitosComponent }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class CrearHabitosRoutingModule { }
