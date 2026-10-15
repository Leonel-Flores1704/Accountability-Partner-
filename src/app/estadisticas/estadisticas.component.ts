import { Component, OnInit, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { HabitApiService } from '../services/habit-api.service';

export interface HabitStatItem {
  habit_id: number;
  title: string;
  color: string;
  icon: string;
  current_streak: number;
  best_streak: number;
  scheduled: number;
  completed: number;
  success_rate: number;
}

export interface StatsData {
  date: string;
  timezone: string;
  success_rate: number;
  scheduled: number;
  completed: number;
  habits: HabitStatItem[];
  heatmap: { date: string; scheduled: number; completed: number }[];
}

@Component({
  selector: 'app-estadisticas',
  templateUrl: './estadisticas.component.html',
  styleUrls: ['./estadisticas.component.scss'],
  standalone: false,
})
export class EstadisticasComponent implements OnInit {
  private habitApi = inject(HabitApiService);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);

  stats: StatsData | null = null;
  isLoading = true;

  async ngOnInit() {
    await this.loadStats();
  }

  ionViewWillEnter() {
    this.loadStats();
  }

  async loadStats(event?: any) {
    if (!event) {
      this.isLoading = true;
      this.cdr.detectChanges();
    }
    try {
      const stats = await this.habitApi.getStats(30);
      this.ngZone.run(() => {
        this.stats = stats;
        this.isLoading = false;
        this.cdr.detectChanges();
      });
    } catch (e) {
      console.warn('Error al cargar estadísticas', e);
      this.ngZone.run(() => {
        this.isLoading = false;
        this.cdr.detectChanges();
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

  getBestCurrentStreak(): number {
    if (!this.stats?.habits || this.stats.habits.length === 0) return 0;
    return Math.max(...this.stats.habits.map(h => h.current_streak || 0));
  }
}
