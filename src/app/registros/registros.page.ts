import { Component, OnInit, OnDestroy } from '@angular/core';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';
import { GraphqlApiService, HabitLogGql, HabitLogPageGql } from '../services/graphql-api.service';
import { SqliteService, PagedResult, HabitLogRow } from '../services/sqlite.service';

type ConnectionMode = 'online' | 'offline';

@Component({
  selector: 'app-registros',
  templateUrl: './registros.page.html',
  styleUrls: ['./registros.page.scss'],
  standalone: false,
})
export class RegistrosPage implements OnInit, OnDestroy {
  private graphqlApi = inject(GraphqlApiService);
  private sqliteService = inject(SqliteService);
  private router = inject(Router);

  // ─── Estado de conexión ─────────────────────────────────────────────────
  mode: ConnectionMode = 'online';
  isDetecting = false;

  // ─── Datos ─────────────────────────────────────────────────────────────
  items: HabitLogGql[] = [];
  total = 0;
  page = 1;
  pageSize = 20;
  totalPages = 1;
  isLoading = false;

  // ─── Filtros ────────────────────────────────────────────────────────────
  statusFilter = '';
  pageSizeOptions = [20, 50, 100];

  get modeLabel(): string {
    return this.mode === 'online'
      ? 'ONLINE · MySQL :3306'
      : 'OFFLINE · SQLite local';
  }

  async ngOnInit(): Promise<void> {
    await this.detectMode();
    await this.loadPage();
  }

  ngOnDestroy(): void {}

  // ─── Detección automática de modo ──────────────────────────────────────

  async detectMode(): Promise<void> {
    this.isDetecting = true;
    try {
      const online = await this.graphqlApi.ping(3000);
      this.mode = online ? 'online' : 'offline';
    } catch {
      this.mode = 'offline';
    } finally {
      this.isDetecting = false;
    }
  }

  async toggleMode(): Promise<void> {
    this.mode = this.mode === 'online' ? 'offline' : 'online';
    this.page = 1;
    await this.loadPage();
  }

  // ─── Carga de registros ─────────────────────────────────────────────────

  async loadPage(): Promise<void> {
    if (this.isLoading) return;
    this.isLoading = true;

    try {
      if (this.mode === 'online') {
        await this.loadOnline();
      } else {
        await this.loadOffline();
      }
    } catch (err: any) {
      const msg = err?.message || 'Error desconocido';
      // Si falla online, intentar cambiar a offline
      if (this.mode === 'online') {
        this.mode = 'offline';
        await this.loadOffline().catch(() => {});
        Swal.fire({
          icon: 'warning',
          title: 'Sin conexión',
          text: 'Se cambió a modo OFFLINE · SQLite local.',
          heightAuto: false,
        });
      } else {
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: msg,
          heightAuto: false,
        });
      }
    } finally {
      this.isLoading = false;
    }
  }

  private async loadOnline(): Promise<void> {
    const result: HabitLogPageGql = await this.graphqlApi.habitLogs(
      this.page,
      this.pageSize,
      undefined,
      this.statusFilter || undefined
    );
    this.items = result.items;
    this.total = result.total;
    this.totalPages = result.totalPages;
    this.page = result.page;
  }

  private async loadOffline(): Promise<void> {
    await this.sqliteService.initDB();
    const result: PagedResult<HabitLogRow> = await this.sqliteService.getHabitLogs(
      this.page,
      this.pageSize,
      undefined,
      this.statusFilter || undefined
    );
    // Mapear HabitLogRow → HabitLogGql (mismo shape, distintos nombres)
    this.items = result.items.map(r => ({
      id: String(r.id),
      habitId: r.habit_id,
      date: r.date,
      status: r.status,
      progressTime: r.progress_time,
      completedAt: r.completed_at,
    }));
    this.total = result.total;
    this.totalPages = result.totalPages;
    this.page = result.page;
  }

  // ─── Paginación ────────────────────────────────────────────────────────

  async prevPage(): Promise<void> {
    if (this.page <= 1) return;
    this.page--;
    await this.loadPage();
  }

  async nextPage(): Promise<void> {
    if (this.page >= this.totalPages) return;
    this.page++;
    await this.loadPage();
  }

  async onPageSizeChange(): Promise<void> {
    this.page = 1;
    await this.loadPage();
  }

  async onStatusFilterChange(): Promise<void> {
    this.page = 1;
    await this.loadPage();
  }

  // ─── Sincronización ────────────────────────────────────────────────────

  async syncToSQLite(): Promise<void> {
    if (this.mode === 'offline') {
      Swal.fire({
        icon: 'info',
        title: 'Sin conexión',
        text: 'Debes estar en modo ONLINE para sincronizar.',
        heightAuto: false,
      });
      return;
    }

    let currentPage = 0;
    let totalPages = 1;

    Swal.fire({
      title: 'Sincronizando...',
      html: '<p>Iniciando sincronización</p>',
      allowOutsideClick: false,
      allowEscapeKey: false,
      didOpen: () => Swal.showLoading(),
      heightAuto: false,
    });

    await this.sqliteService.initDB();

    try {
      const result = await this.graphqlApi.syncHabitLogs((page, tPages, synced) => {
        currentPage = page;
        totalPages = tPages;
        const pct = Math.round((page / tPages) * 100);
        Swal.update({
          html: `<p>Página ${page} de ${tPages} · ${synced} registros sincronizados (${pct}%)</p>`,
        });
      });

      Swal.fire({
        icon: 'success',
        title: 'Sincronización completa',
        text: `${result.synced} registros guardados en SQLite local.`,
        heightAuto: false,
      });
    } catch (err: any) {
      Swal.fire({
        icon: 'error',
        title: 'Error en sincronización',
        text: err?.message || 'Error desconocido',
        heightAuto: false,
      });
    }
  }

  // ─── Helpers de UI ─────────────────────────────────────────────────────

  get pages(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  formatDate(d: string): string {
    if (!d) return '-';
    return d.slice(0, 10);
  }

  formatDatetime(d: string | null): string {
    if (!d) return '-';
    return d.replace('T', ' ').slice(0, 16);
  }

  goBack(): void {
    this.router.navigate(['/tabs/user-home']);
  }
}
