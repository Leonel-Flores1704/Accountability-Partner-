import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';

import { EstadisticasRoutingModule } from './estadisticas-routing-module';
import { EstadisticasComponent } from './estadisticas.component';

@NgModule({
  declarations: [EstadisticasComponent],
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    EstadisticasRoutingModule
  ]
})
export class EstadisticasModule { }
