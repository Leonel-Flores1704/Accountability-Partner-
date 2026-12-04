import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { Network } from '@capacitor/network';
import type { PluginListenerHandle } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import Swal from 'sweetalert2';
import { TodayHabitsResponse } from '../services/habit-api.service';
import { HabitOfflineService, OfflineHabitSession, OfflineHabitView } from '../services/habit-offline.service';
import { TimerModalComponent } from './timer-modal/timer-modal.component';
import { HabitFormComponent } from '../crear-habitos/habit-form/habit-form.component';

type HabitView = 'pending' | 'completed';
type ExtendedHabit = TodayHabitsResponse['habits'][0];

@Component({
  selector: 'app-habitos-hoy',
  templateUrl: './habitos-hoy.component.html',
  styleUrls: ['./habitos-hoy.component.scss'],
  standalone: false
})
export class HabitosHoyComponent implements OnInit, OnDestroy {
  private offlineHabits = inject(HabitOfflineService);
  private modalCtrl = inject(ModalController);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);
  private networkListener?: PluginListenerHandle;
  private session?: OfflineHabitSession;
  private loadVersion = 0;
  private initialized = false;
  private destroyed = false;
  private readonly savingHabits = new Set<number>();

  currentSegment: HabitView = 'pending';
  
  pendingHabits: ExtendedHabit[] = [];
  completedHabits: ExtendedHabit[] = [];
  
  isLoading = true;
  isOffline = false;
  needsLogin = false;
  syncError = false;
  queuedChanges = 0;
  cachedDay?: string;
  canRecord = false;

  async ngOnInit() {
    try {
      const listener = await Network.addListener('networkStatusChange', status => {
        if (this.destroyed) return;
        this.ngZone.run(() => {
          this.isOffline = !status.connected;
          void this.loadHabits(true);
        });
      });
      if (this.destroyed) {
        await listener.remove();
        return;
      }
      this.networkListener = listener;
      this.isOffline = !(await Network.getStatus()).connected;
    } catch {
      this.isOffline = !navigator.onLine;
    }

    this.initialized = true;
    await this.loadHabits();
  }

  ngOnDestroy() {
    this.destroyed = true;
    void this.networkListener?.remove();
  }

  ionViewWillEnter() {
    if (this.initialized) void this.loadHabits(true);
  }

  async doRefresh(event: any) {
    await this.loadHabits(true);
    await event.target.complete();
  }

  async loadHabits(forceRefresh = false) {
    if (this.destroyed) return;
    const version = ++this.loadVersion;
    if (!forceRefresh) this.isLoading = true;

    try {
      const session = await this.offlineHabits.getSession();
      if (this.destroyed || version !== this.loadVersion) return;
      this.session = session;
      this.needsLogin = session?.token === 'offline_session';
      this.syncError = false;
      this.render(session && this.offlineHabits.view(session));

      if (session && !this.isOffline) {
        const result = await this.offlineHabits.refresh(session);
        if (this.destroyed || version !== this.loadVersion) return;
        this.needsLogin = result === 'login';
        this.syncError = result === 'error';
        this.render(this.offlineHabits.view(session));
      }
    } catch {
      if (!this.destroyed && version === this.loadVersion) {
        this.syncError = true;
        this.render(undefined);
      }
    } finally {
      if (!this.destroyed && version === this.loadVersion) {
        this.isLoading = false;
        this.cdr.detectChanges();
      }
    }
  }

  private render(view: OfflineHabitView | undefined) {
    this.pendingHabits = this.sortHabits(view?.day?.pending ?? []);
    this.completedHabits = view?.day?.completed ?? [];
    this.cachedDay = view?.day?.date;
    this.canRecord = view?.currentDay ?? false;
    this.queuedChanges = view?.queued ?? 0;
    if (view?.day) this.isLoading = false;
    this.cdr.detectChanges();
  }

  sortHabits(habits: ExtendedHabit[]): ExtendedHabit[] {
    const priorityMap: Record<string, number> = { URGENT: 1, HIGH: 2, MEDIUM: 3, LOW: 4 };
    return [...habits].sort((a, b) => (priorityMap[a.priority] || 99) - (priorityMap[b.priority] || 99));
  }

  segmentChanged(event: any) {
    this.currentSegment = event.detail.value;
  }

  getIconBgColor(hexColor?: string): string {
    const hex = hexColor || '#1cb23a';
    if (hex.startsWith('#') && hex.length === 7) {
      const r = parseInt(hex.substring(1, 3), 16);
      const g = parseInt(hex.substring(3, 5), 16);
      const b = parseInt(hex.substring(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, 0.12)`;
    }
    return 'rgba(28, 178, 58, 0.12)';
  }

  getPriorityLabel(priority: string): string {
    const map: Record<string, string> = {
      URGENT: 'Urgente',
      HIGH: 'Alta',
      MEDIUM: 'Media',
      LOW: 'Baja'
    };
    return map[priority] || priority;
  }

  getFrequencyLabel(habit: ExtendedHabit): string {
    if (habit.frequency_type === 'DAILY') return 'Diario';
    if (habit.frequency_type === 'ONCE') return 'Una vez';
    if (habit.frequency_type === 'SPECIFIC_DAYS') return 'Días seleccionados';
    return 'Programado';
  }

  getDurationMinutes(habit: ExtendedHabit): number {
    return Math.max(1, Math.round((habit.timer_duration || 0) / 60));
  }

  async handleHabitCardClick(habit: ExtendedHabit) {
    if (this.currentSegment === 'pending') {
      if (habit.type === 'TIMER') {
        await this.openTimerModal(habit);
      } else {
        await this.toggleHabit(habit);
      }
    } else {
      // En completados, click pregunta o deshace
      await this.toggleHabit(habit);
    }
  }

  async openTimerModal(habit: ExtendedHabit, event?: Event) {
    if (event) {
      event.stopPropagation();
    }
    const session = this.session;
    const date = session && this.recordDate(session);
    if (!session || !date) return;

    const modal = await this.modalCtrl.create({
      component: TimerModalComponent,
      componentProps: { habit, session, date },
      backdropDismiss: false,
      cssClass: 'timer-modal-class'
    });
    
    await modal.present();
    const { role } = await modal.onWillDismiss();
    
    if (role === 'complete' || role === 'cancel') {
      await this.loadHabits(true);
    }
  }

  async openCreateHabitModal() {
    const modal = await this.modalCtrl.create({
      component: HabitFormComponent
    });

    await modal.present();
    const { role } = await modal.onWillDismiss();

    if (role === 'create' || role === 'update') {
      await this.loadHabits(true);
      Swal.fire({
        toast: true,
        position: 'bottom',
        icon: 'success',
        title: '¡Nuevo hábito creado!',
        showConfirmButton: false,
        timer: 2000,
        heightAuto: false
      });
    }
  }

  async toggleHabit(habit: ExtendedHabit, event?: Event) {
    if (event) {
      event.stopPropagation();
    }

    const session = this.session;
    const date = session && this.recordDate(session);
    if (!session || !date || this.savingHabits.has(habit.id)) return;

    this.savingHabits.add(habit.id);
    try {
      await this.offlineHabits.record(session, {
        action: this.currentSegment === 'pending' ? 'complete' : 'undo', habitId: habit.id, date,
      });
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => navigator.vibrate?.(40));
      await this.loadHabits(true);
    } catch {
      this.showToast('No se pudo guardar el cambio en este dispositivo.');
    } finally {
      this.savingHabits.delete(habit.id);
    }
  }

  private recordDate(session: OfflineHabitSession): string | undefined {
    const view = this.offlineHabits.view(session);
    if (view.currentDay) return view.day?.date;
    void this.loadHabits(true);
    this.showToast('Actualiza los hábitos de hoy para poder registrar cambios.');
    return undefined;
  }

  private showToast(message: string) {
    Swal.fire({
      toast: true,
      position: 'bottom',
      icon: 'info',
      title: message,
      showConfirmButton: false,
      timer: 3000,
      background: '#ffffff',
      color: '#1a2e2a',
      heightAuto: false
    });
  }
}
