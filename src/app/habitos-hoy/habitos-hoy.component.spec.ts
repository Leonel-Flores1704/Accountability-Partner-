import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { HabitOfflineService, OfflineHabitSession } from '../services/habit-offline.service';

import { HabitosHoyComponent } from './habitos-hoy.component';

describe('HabitosHoyComponent', () => {
  let component: HabitosHoyComponent;
  let fixture: ComponentFixture<HabitosHoyComponent>;
  let offlineHabits: jasmine.SpyObj<HabitOfflineService>;

  beforeEach(() => {
    offlineHabits = jasmine.createSpyObj('HabitOfflineService', ['getSession', 'view', 'refresh']);
    offlineHabits.getSession.and.resolveTo(undefined);
    TestBed.configureTestingModule({
      declarations: [HabitosHoyComponent], imports: [CommonModule, IonicModule.forRoot()],
      providers: [{ provide: HabitOfflineService, useValue: offlineHabits }],
    });
    fixture = TestBed.createComponent(HabitosHoyComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('synchronizes on the online event after loading offline', async () => {
    spyOnProperty(navigator, 'onLine', 'get').and.returnValue(false);
    const session: OfflineHabitSession = { apiUrl: 'http://example.test', userId: 1, token: 'test', storageKey: 'test' };
    let finishInitialLoad!: () => void;
    const initialLoad = new Promise<void>(resolve => { finishInitialLoad = resolve; });
    offlineHabits.getSession.and.resolveTo(session);
    offlineHabits.view.and.callFake(() => {
      finishInitialLoad();
      return { currentDay: true, queued: 1 };
    });
    fixture.detectChanges();
    await initialLoad;
    expect(component.isOffline).toBeTrue();
    expect(offlineHabits.refresh).not.toHaveBeenCalled();

    let finishSync!: () => void;
    const syncStarted = new Promise<void>(resolve => { finishSync = resolve; });
    offlineHabits.refresh.and.callFake(async () => {
      finishSync();
      return 'ok';
    });
    window.dispatchEvent(new Event('online'));
    await syncStarted;
    expect(component.isOffline).toBeFalse();
    expect(offlineHabits.refresh).toHaveBeenCalledOnceWith(session);
  });
});
