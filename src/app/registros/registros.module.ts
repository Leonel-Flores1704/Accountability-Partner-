import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { RegistrosRoutingModule } from './registros-routing.module';
import { RegistrosPage } from './registros.page';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    RegistrosRoutingModule,
  ],
  declarations: [RegistrosPage],
})
export class RegistrosModule {}

