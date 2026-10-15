import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular/lazy';

import { NetworkLoggerModalComponent } from './network-logger-modal.component';

describe('NetworkLoggerModalComponent', () => {
  let component: NetworkLoggerModalComponent;
  let fixture: ComponentFixture<NetworkLoggerModalComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [NetworkLoggerModalComponent],
      imports: [IonicModule.forRoot()],
    });

    fixture = TestBed.createComponent(NetworkLoggerModalComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
