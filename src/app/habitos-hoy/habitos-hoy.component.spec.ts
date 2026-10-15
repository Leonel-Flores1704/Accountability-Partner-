import { ComponentFixture, TestBed } from '@angular/core/testing';

import { HabitosHoyComponent } from './habitos-hoy.component';

describe('HabitosHoyComponent', () => {
  let component: HabitosHoyComponent;
  let fixture: ComponentFixture<HabitosHoyComponent>;

  beforeEach(() => {
    fixture = TestBed.createComponent(HabitosHoyComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
