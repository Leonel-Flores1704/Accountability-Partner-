import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { DataSourcesPageRoutingModule } from './data-sources-routing.module';

import { DataSourcesPage } from './data-sources.page';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    DataSourcesPageRoutingModule
  ],
  declarations: [DataSourcesPage]
})
export class DataSourcesPageModule {}
