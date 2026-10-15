import { Component, OnInit, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { HabitApiService, Habit } from '../services/habit-api.service';
import { HabitFormComponent } from './habit-form/habit-form.component';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-crear-habitos',
  templateUrl: './crear-habitos.component.html',
  styleUrls: ['./crear-habitos.component.scss'],
  standalone: false
})
export class CrearHabitosComponent implements OnInit {
  private habitApi = inject(HabitApiService);
  private modalCtrl = inject(ModalController);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);

  activeHabits: Habit[] = [];
  isLoading = true;

  async ngOnInit() {
    await this.loadHabits();
  }

  ionViewWillEnter() {
    this.loadHabits();
  }

  async loadHabits(event?: any) {
    if (!event) {
      this.isLoading = true;
      this.cdr.detectChanges();
    }
    try {
      const habits = await this.habitApi.getActiveHabits();
      this.ngZone.run(() => {
        this.activeHabits = habits || [];
        this.isLoading = false;
        this.cdr.detectChanges();
      });
    } catch (error) {
      this.ngZone.run(() => {
        this.isLoading = false;
        this.cdr.detectChanges();
      });
      Swal.fire({
        title: 'Error',
        text: 'No se pudieron cargar tus hábitos',
        icon: 'error',
        confirmButtonColor: '#053939',
        heightAuto: false
      });
    } finally {
      this.ngZone.run(() => {
        this.isLoading = false;
        if (event) event.target.complete();
        this.cdr.detectChanges();
      });
    }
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

  getFrequencyLabel(habit: Habit): string {
    if (habit.frequency_type === 'DAILY') return 'Diario';
    if (habit.frequency_type === 'ONCE') return 'Una vez';
    if (habit.frequency_type === 'SPECIFIC_DAYS') return 'Días específicos';
    return 'Programado';
  }

  getDurationMinutes(habit: Habit): number {
    return Math.max(1, Math.round((habit.timer_duration || 0) / 60));
  }

  async openHabitForm(habitToEdit?: Habit, event?: Event) {
    if (event) {
      event.stopPropagation();
    }
    const modal = await this.modalCtrl.create({
      component: HabitFormComponent,
      componentProps: { habitToEdit }
    });

    await modal.present();

    const { data, role } = await modal.onWillDismiss();

    if (role === 'create' || role === 'update') {
      await this.loadHabits();
      Swal.fire({
        toast: true,
        position: 'bottom',
        icon: 'success',
        title: role === 'create' ? 'Hábito creado' : 'Hábito actualizado',
        showConfirmButton: false,
        timer: 2000,
        heightAuto: false
      });
    }
  }

  async archiveHabit(habit: Habit, event?: Event) {
    if (event) {
      event.stopPropagation();
    }
    const result = await Swal.fire({
      title: '¿Archivar hábito?',
      text: `Dejarás de ver "${habit.title}" en tus tareas diarias.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, archivar',
      confirmButtonColor: '#dc2626',
      cancelButtonText: 'Cancelar',
      cancelButtonColor: '#64748b',
      reverseButtons: true,
      heightAuto: false
    });

    if (result.isConfirmed) {
      try {
        await this.habitApi.archiveHabit(habit.id);
        this.ngZone.run(() => {
          this.activeHabits = this.activeHabits.filter(h => h.id !== habit.id);
          this.cdr.detectChanges();
        });
        Swal.fire({
          toast: true,
          position: 'bottom',
          icon: 'success',
          title: 'Hábito archivado',
          showConfirmButton: false,
          timer: 2000,
          heightAuto: false
        });
      } catch (error) {
        Swal.fire({
          title: 'Error',
          text: 'No se pudo archivar el hábito',
          icon: 'error',
          confirmButtonColor: '#053939',
          heightAuto: false
        });
      }
    }
  }
}
