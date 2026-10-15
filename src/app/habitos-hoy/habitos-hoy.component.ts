import { Component, OnInit, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { Network, ConnectionStatus } from '@capacitor/network';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import Swal from 'sweetalert2';
import { HabitApiService, TodayHabitsResponse } from '../services/habit-api.service';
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
export class HabitosHoyComponent implements OnInit {
  private habitApi = inject(HabitApiService);
  private modalCtrl = inject(ModalController);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);

  currentSegment: HabitView = 'pending';
  
  pendingHabits: ExtendedHabit[] = [];
  completedHabits: ExtendedHabit[] = [];
  
  isLoading = true;
  isOffline = false;

  async ngOnInit() {
    Network.addListener('networkStatusChange', (status: ConnectionStatus) => {
      this.ngZone.run(() => {
        this.isOffline = !status.connected;
        if (this.isOffline) {
          this.showToast('Sin conexión a internet. Mostrando datos guardados.');
        }
        this.cdr.detectChanges();
      });
    });

    const status = await Network.getStatus();
    this.isOffline = !status.connected;

    await this.loadHabits();
  }

  ionViewWillEnter() {
    this.loadHabits();
  }

  async doRefresh(event: any) {
    await this.loadHabits(true);
    this.ngZone.run(() => {
      event.target.complete();
      this.cdr.detectChanges();
    });
  }

  async loadHabits(forceRefresh = false) {
    if (!forceRefresh) {
      this.isLoading = true;
      this.cdr.detectChanges();
    }
    
    if (this.isOffline) {
      this.ngZone.run(() => {
        this.loadFromCache();
        if (!forceRefresh) this.isLoading = false;
        this.cdr.detectChanges();
      });
      return;
    }

    try {
      const [pendingRes, completedRes] = await Promise.all([
        this.habitApi.getTodayHabits('pending'),
        this.habitApi.getTodayHabits('completed')
      ]);

      this.ngZone.run(() => {
        this.pendingHabits = this.sortHabits(pendingRes.habits || []);
        this.completedHabits = this.sortHabits(completedRes.habits || []);

        localStorage.setItem('cached_pending', JSON.stringify(this.pendingHabits));
        localStorage.setItem('cached_completed', JSON.stringify(this.completedHabits));
        this.isLoading = false;
        this.cdr.detectChanges();
      });
      
    } catch (error) {
      console.error(error);
      this.ngZone.run(() => {
        this.loadFromCache();
        this.showToast('No se pudo actualizar. Mostrando datos locales.');
        this.isLoading = false;
        this.cdr.detectChanges();
      });
    } finally {
      this.ngZone.run(() => {
        if (!forceRefresh) {
          this.isLoading = false;
        }
        this.cdr.detectChanges();
      });
    }
  }

  loadFromCache() {
    const p = localStorage.getItem('cached_pending');
    const c = localStorage.getItem('cached_completed');
    if (p) this.pendingHabits = JSON.parse(p);
    if (c) this.completedHabits = JSON.parse(c);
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
    const modal = await this.modalCtrl.create({
      component: TimerModalComponent,
      componentProps: { habit },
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

    if (this.isOffline) {
      Swal.fire({
        title: 'Sin conexión',
        text: 'Necesitas internet para completar hábitos.',
        icon: 'warning',
        confirmButtonColor: '#053939',
        heightAuto: false
      });
      return;
    }

    // Vibración suave al interactuar
    try {
      Haptics.impact({ style: ImpactStyle.Light });
    } catch (e) {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(40);
      }
    }

    const isCompleting = this.currentSegment === 'pending';
    
    // 1. Actualización Optimista en UI
    this.ngZone.run(() => {
      if (isCompleting) {
        this.pendingHabits = this.pendingHabits.filter(h => h.id !== habit.id);
        this.completedHabits.unshift({ ...habit, status: 'COMPLETED' });
      } else {
        this.completedHabits = this.completedHabits.filter(h => h.id !== habit.id);
        this.pendingHabits.unshift({ ...habit, status: 'PENDING' });
        this.pendingHabits = this.sortHabits(this.pendingHabits);
      }
      this.cdr.detectChanges();
    });

    // 2. Notificación en servidor
    try {
      if (isCompleting) {
        await this.habitApi.markAsCompleted(habit.id);
      } else {
        await this.habitApi.undoCompletion(habit.id);
      }
    } catch (error) {
      // Reversión (Rollback)
      this.ngZone.run(() => {
        if (isCompleting) {
          this.completedHabits = this.completedHabits.filter(h => h.id !== habit.id);
          this.pendingHabits.push(habit);
          this.pendingHabits = this.sortHabits(this.pendingHabits);
        } else {
          this.pendingHabits = this.pendingHabits.filter(h => h.id !== habit.id);
          this.completedHabits.unshift(habit);
        }
        this.cdr.detectChanges();
      });
      Swal.fire({
        title: 'Error',
        text: 'No se pudo guardar el cambio. Intenta de nuevo.',
        icon: 'error',
        confirmButtonColor: '#053939',
        heightAuto: false
      });
    }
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
