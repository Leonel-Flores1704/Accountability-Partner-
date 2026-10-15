import { Component, Input, inject } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { NetworkLog } from '../../services/network-logger.service';

@Component({
  selector: 'app-network-logger-modal',
  templateUrl: './network-logger-modal.component.html',
  styleUrls: ['./network-logger-modal.component.scss'],
  standalone: false
})
export class NetworkLoggerModalComponent {
  @Input() logs: NetworkLog[] = [];
  @Input() title: string = 'Network Logs';
  @Input() isErrorView: boolean = false;

  private modalCtrl = inject(ModalController);

  close() {
    this.modalCtrl.dismiss();
  }
}
