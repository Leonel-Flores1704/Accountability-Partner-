import { Component, inject, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ApiConfigService, ApiConnectionData } from '../services/api-config.service';
import { GraphqlApiService } from '../services/graphql-api.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-data-sources',
  templateUrl: './data-sources.page.html',
  styleUrls: ['./data-sources.page.scss'],
  standalone: false
})
export class DataSourcesPage implements OnInit {
  private apiConfig = inject(ApiConfigService);
  private graphqlApi = inject(GraphqlApiService);
  private router = inject(Router);

  connectionData: ApiConnectionData = {
    protocol: 'http',
    ip: '',
    port: '80'
  };

  graphqlPort: string = '4000';

  async ngOnInit() {
    this.connectionData = await this.apiConfig.getConnectionData();
    this.graphqlPort = await this.graphqlApi.getGraphqlPort();
  }

  async save() {
    await this.apiConfig.setConnectionData(this.connectionData);
    await this.graphqlApi.setGraphqlPort(this.graphqlPort);
    Swal.fire({
      icon: 'success',
      title: 'Guardado',
      text: 'La configuración de origen de datos ha sido actualizada.',
      timer: 2000,
      showConfirmButton: false,
      heightAuto: false
    });
    this.router.navigate(['/tabs/user-home']);
  }

  goBack() {
    this.router.navigate(['/tabs/user-home']);
  }
}
