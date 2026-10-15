import { Component, inject, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ApiConfigService, ApiConnectionData } from '../services/api-config.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-data-sources',
  templateUrl: './data-sources.page.html',
  styleUrls: ['./data-sources.page.scss'],
  standalone: false
})
export class DataSourcesPage implements OnInit {
  private apiConfig = inject(ApiConfigService);
  private router = inject(Router);

  connectionData: ApiConnectionData = {
    protocol: 'http',
    ip: '',
    port: '80'
  };

  ngOnInit() {
    this.apiConfig.getConnectionData().then(data => {
      this.connectionData = data;
    });
  }

  async save() {
    await this.apiConfig.setConnectionData(this.connectionData);
    Swal.fire({
      icon: 'success',
      title: 'Guardado',
      text: 'La configuración de origen de datos ha sido actualizada.',
      timer: 2000,
      showConfirmButton: false
    });
    this.router.navigate(['/tabs/user-home']);
  }

  goBack() {
    this.router.navigate(['/tabs/user-home']);
  }
}
