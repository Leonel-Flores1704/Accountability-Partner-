import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';

import { CrearHabitosRoutingModule } from './crear-habitos-routing-module';
import { CrearHabitosComponent } from './crear-habitos.component';
import { HabitFormComponent } from './habit-form/habit-form.component';

@NgModule({
  declarations: [CrearHabitosComponent, HabitFormComponent],
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    IonicModule,
    CrearHabitosRoutingModule
  ],
  exports: [HabitFormComponent]
})
export class CrearHabitosModule { }
