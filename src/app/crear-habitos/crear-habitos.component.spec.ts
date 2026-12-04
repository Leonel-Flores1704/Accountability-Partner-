import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { HabitApiService } from '../services/habit-api.service';

import { CrearHabitosComponent } from './crear-habitos.component';

describe('CrearHabitosComponent', () => {
  let component: CrearHabitosComponent;
  let fixture: ComponentFixture<CrearHabitosComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [CrearHabitosComponent], imports: [CommonModule, IonicModule.forRoot()],
      providers: [{ provide: HabitApiService, useValue: { getActiveHabits: async () => [] } }],
    });
    fixture = TestBed.createComponent(CrearHabitosComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
