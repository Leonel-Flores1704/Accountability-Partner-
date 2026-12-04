import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { DashboardPage } from './dashboard.page';

describe('DashboardPage', () => {
  let component: DashboardPage;
  let fixture: ComponentFixture<DashboardPage>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [DashboardPage], imports: [CommonModule, FormsModule, IonicModule.forRoot()],
      providers: [provideRouter([])],
    });
    fixture = TestBed.createComponent(DashboardPage);
    component = fixture.componentInstance;
    spyOn(component, 'getUsers').and.resolveTo();
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
