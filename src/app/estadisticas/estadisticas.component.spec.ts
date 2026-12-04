import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { HabitApiService } from '../services/habit-api.service';

import { EstadisticasComponent } from './estadisticas.component';

describe('EstadisticasComponent', () => {
  let component: EstadisticasComponent;
  let fixture: ComponentFixture<EstadisticasComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [EstadisticasComponent], imports: [CommonModule, IonicModule.forRoot()],
      providers: [{ provide: HabitApiService, useValue: { getStats: async () => ({ data: {} }) } }],
    });
    fixture = TestBed.createComponent(EstadisticasComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
