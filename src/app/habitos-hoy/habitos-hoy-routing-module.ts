import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { HabitosHoyComponent } from './habitos-hoy.component';

const routes: Routes = [
  { path: '', component: HabitosHoyComponent }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class HabitosHoyRoutingModule { }
