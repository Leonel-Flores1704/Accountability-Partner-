import { Component, Input, OnInit, OnDestroy, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { Haptics, NotificationType } from '@capacitor/haptics';
import { Network } from '@capacitor/network';
import { Habit } from '../../services/habit-api.service';
import { HabitOfflineService, OfflineHabitSession } from '../../services/habit-offline.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-timer-modal',
  templateUrl: './timer-modal.component.html',
  styleUrls: ['./timer-modal.component.scss'],
  standalone: false
})
export class TimerModalComponent implements OnInit, OnDestroy {
  @Input() habit!: Habit & { progress_time?: number };
  @Input() session!: OfflineHabitSession;
  @Input() date!: string;

  private modalCtrl = inject(ModalController);
  private offlineHabits = inject(HabitOfflineService);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);

  totalSeconds = 0;
  remainingSeconds = 0;
  progressSeconds = 0;
  
  isRunning = false;
  timerInterval: any;
  saveInterval: any;
  finishTime: string = '--:--';

  ngOnInit() {
    this.totalSeconds = Number(this.habit.timer_duration) || 300;
    this.progressSeconds = Number(this.habit.progress_time) || 0;
    this.remainingSeconds = Math.max(0, this.totalSeconds - this.progressSeconds);

    this.calculateFinishTime();
  }

  ngOnDestroy() {
    this.pauseTimer();
  }

  get totalDurationMinutes(): number {
    return Math.max(1, Math.round(this.totalSeconds / 60));
  }

  get formatTime(): string {
    const m = Math.floor(this.remainingSeconds / 60);
    const s = this.remainingSeconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  get strokeDashoffset(): number {
    if (!this.totalSeconds || this.totalSeconds <= 0) return 0;
    // La barra se consume progresivamente desde 0 hasta 251.33
    const elapsedRatio = (this.totalSeconds - this.remainingSeconds) / this.totalSeconds;
    return Math.min(251.33, Math.max(0, elapsedRatio * 251.33));
  }

  getIconBgColor(): string {
    const hex = this.habit.color || '#1cb23a';
    // Convertir hex a rgba suave
    if (hex.startsWith('#') && hex.length === 7) {
      const r = parseInt(hex.substring(1, 3), 16);
      const g = parseInt(hex.substring(3, 5), 16);
      const b = parseInt(hex.substring(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, 0.14)`;
    }
    return 'rgba(28, 178, 58, 0.14)';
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

  calculateFinishTime() {
    if (!this.isRunning) {
      this.finishTime = '--:--';
      return;
    }
    const now = new Date();
    now.setSeconds(now.getSeconds() + this.remainingSeconds);
    this.finishTime = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  toggleTimer() {
    if (this.isRunning) {
      this.pauseTimer();
    } else {
      this.startTimer();
    }
  }

  startTimer() {
    if (this.remainingSeconds <= 0) return;
    
    this.isRunning = true;
    this.calculateFinishTime();
    this.cdr.detectChanges();

    this.timerInterval = setInterval(() => {
      this.ngZone.run(() => {
        if (this.remainingSeconds > 0) {
          this.remainingSeconds--;
          this.progressSeconds++;
        }

        if (this.remainingSeconds <= 0) {
          this.onTimerFinished();
        }
        this.cdr.detectChanges();
      });
    }, 1000);

    // Guardar progreso cada 10 segundos para no perder data si la app se suspende
    this.saveInterval = setInterval(() => {
      this.saveProgress();
    }, 10000);
  }

  pauseTimer() {
    this.isRunning = false;
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    if (this.saveInterval) {
      clearInterval(this.saveInterval);
      this.saveInterval = null;
    }
    this.calculateFinishTime();
    this.cdr.detectChanges();
  }

  async saveProgress(): Promise<boolean> {
    const progress = this.progressSeconds;
    if (progress <= (this.habit.progress_time ?? 0)) return true;
    try {
      await this.offlineHabits.record(this.session, {
        action: 'progress', habitId: this.habit.id, date: this.date, progressTime: progress,
      });
      this.habit.progress_time = progress;
      void this.syncProgress();
      return true;
    } catch (e) {
      console.warn('No se pudo guardar el progreso parcial en el dispositivo.', e);
      return false;
    }
  }

  async onTimerFinished() {
    this.pauseTimer();
    this.triggerAlarmFeedback();

    try {
      await this.recordCompletion(this.totalSeconds);
      await Swal.fire({
        title: '¡Tiempo Cumplido!',
        text: `Has completado exitosamente "${this.habit.title}". ¡Excelente trabajo!`,
        icon: 'success',
        confirmButtonText: 'Genial',
        confirmButtonColor: '#053939',
        heightAuto: false
      });
      this.modalCtrl.dismiss({ completed: true, habit: this.habit }, 'complete');
    } catch (error) {
      Swal.fire({
        title: 'Error',
        text: 'El tiempo terminó, pero no se pudo guardar el avance en este dispositivo.',
        icon: 'error',
        heightAuto: false
      });
    }
  }

  private triggerAlarmFeedback() {
    // 1. Vibración con Capacitor Haptics
    try {
      Haptics.notification({ type: NotificationType.Success });
      Haptics.vibrate({ duration: 800 });
    } catch (e) {}

    // Fallback Web Vibration API
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([300, 150, 300, 150, 500]);
      } catch (e) {}
    }

    // 2. Beep suave con AudioContext
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
        osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15); // A5
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.6);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.6);
      }
    } catch (e) {}
  }

  async giveUp() {
    this.pauseTimer();
    const elapsedMinutes = Math.floor(this.progressSeconds / 60);
    const elapsedSecs = this.progressSeconds % 60;
    const elapsedFormatted = `${elapsedMinutes}m ${elapsedSecs}s`;

    const result = await Swal.fire({
      title: '¿Detener cronómetro?',
      text: `Progreso acumulado: ${elapsedFormatted}. ¿Qué deseas hacer con este hábito?`,
      icon: 'question',
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: 'Marcar completado',
      confirmButtonColor: '#1cb23a',
      denyButtonText: 'Guardar progreso parcial',
      denyButtonColor: '#053939',
      cancelButtonText: 'Continuar cronómetro',
      cancelButtonColor: '#64748b',
      heightAuto: false
    });

    if (result.isConfirmed) {
      // Marcar completado
      try {
        await this.recordCompletion(this.progressSeconds);
        Swal.fire({
          toast: true,
          position: 'bottom',
          icon: 'success',
          title: '¡Hábito marcado como completado!',
          timer: 2000,
          showConfirmButton: false,
          heightAuto: false
        });
        this.modalCtrl.dismiss({ completed: true, habit: this.habit }, 'complete');
      } catch (e) {
        Swal.fire({
          title: 'Error',
          text: 'No se pudo completar el hábito.',
          icon: 'error',
          heightAuto: false
        });
      }
    } else if (result.isDenied) {
      // Guardar progreso parcial y salir
      if (!await this.saveProgress()) {
        await this.showProgressError();
        return;
      }
      Swal.fire({
        toast: true,
        position: 'bottom',
        icon: 'info',
        title: 'Progreso parcial guardado',
        timer: 2000,
        showConfirmButton: false,
        heightAuto: false
      });
      this.modalCtrl.dismiss({ progress: this.progressSeconds, habit: this.habit }, 'cancel');
    } else {
      // El usuario eligió continuar
      this.startTimer();
    }
  }

  async close() {
    this.pauseTimer();
    if (!await this.saveProgress()) {
      await this.showProgressError();
      return;
    }
    this.modalCtrl.dismiss(null, 'cancel');
  }

  private recordCompletion(progressTime: number): Promise<void> {
    return this.offlineHabits.record(this.session, {
      action: 'complete', habitId: this.habit.id, date: this.date, progressTime,
    });
  }

  private async syncProgress(): Promise<void> {
    const status = await Network.getStatus().catch(() => ({ connected: navigator.onLine }));
    if (status.connected) await this.offlineHabits.refresh(this.session);
  }

  private showProgressError() {
    return Swal.fire('Error', 'No se pudo guardar el avance en este dispositivo.', 'error');
  }
}
