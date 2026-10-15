import { Component, Input, OnInit, OnDestroy, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { Haptics, NotificationType } from '@capacitor/haptics';
import { HabitApiService, Habit } from '../../services/habit-api.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-timer-modal',
  templateUrl: './timer-modal.component.html',
  styleUrls: ['./timer-modal.component.scss'],
  standalone: false
})
export class TimerModalComponent implements OnInit, OnDestroy {
  @Input() habit!: Habit & { progress_time?: number };

  private modalCtrl = inject(ModalController);
  private habitApi = inject(HabitApiService);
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

  async saveProgress() {
    if (this.progressSeconds <= 0) return;
    try {
      await this.habitApi.saveTimerProgress(this.habit.id, this.progressSeconds);
      this.habit.progress_time = this.progressSeconds;
    } catch (e) {
      console.warn('No se pudo guardar el progreso parcial en el servidor.', e);
    }
  }

  async onTimerFinished() {
    this.pauseTimer();
    this.triggerAlarmFeedback();

    try {
      await this.habitApi.markAsCompleted(this.habit.id, this.totalSeconds);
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
        text: 'El tiempo terminó, pero hubo un error registrándolo en el servidor.',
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
        await this.habitApi.markAsCompleted(this.habit.id, this.progressSeconds);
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
      await this.saveProgress();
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
    if (this.progressSeconds > 0) {
      await this.saveProgress();
    }
    this.modalCtrl.dismiss(null, 'cancel');
  }
}
