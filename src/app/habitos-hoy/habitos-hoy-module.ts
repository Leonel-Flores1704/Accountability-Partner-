import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';

import { HabitosHoyRoutingModule } from './habitos-hoy-routing-module';
import { HabitosHoyComponent } from './habitos-hoy.component';
import { TimerModalComponent } from './timer-modal/timer-modal.component';
import { CrearHabitosModule } from '../crear-habitos/crear-habitos-module';

@NgModule({
  declarations: [HabitosHoyComponent, TimerModalComponent],
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    HabitosHoyRoutingModule,
    CrearHabitosModule
  ]
})
export class HabitosHoyModule { }
