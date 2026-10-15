import { Component, inject } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { NetworkLoggerService } from './services/network-logger.service';
import { NetworkLoggerModalComponent } from './components/network-logger-modal/network-logger-modal.component';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false
})
export class AppComponent {
  private networkLogger = inject(NetworkLoggerService);
  private modalCtrl = inject(ModalController);

  constructor() {
    this.networkLogger.onError$.subscribe(async (errorLog) => {
      // Evitar abrir múltiples modales si ya hay uno
      const top = await this.modalCtrl.getTop();
      if (top && top.id === 'network-error-modal') {
        return; // Ya está abierto
      }

      const modal = await this.modalCtrl.create({
        component: NetworkLoggerModalComponent,
        id: 'network-error-modal',
        backdropDismiss: true,
        componentProps: { 
          logs: [errorLog],
          title: 'Error de Red / API',
          isErrorView: true
        }
      });
      await modal.present();
    });
  }
}
