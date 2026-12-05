import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

export interface NetworkLog {
  id: string;
  timestamp: Date;
  method: string;
  url: string;
  reqHeaders?: any;
  reqPayload?: any;
  status?: number;
  resData?: any;
  error?: any;
  isError: boolean;
  ipTarget: string;
}

@Injectable({ providedIn: 'root' })
export class NetworkLoggerService {
  private logs: NetworkLog[] = [];
  public logs$ = new Subject<NetworkLog[]>();
  public onError$ = new Subject<NetworkLog>(); // Para lanzar modal global

  addLog(log: Omit<NetworkLog, 'id' | 'timestamp'>, notifyOnError = true) {
    const newLog: NetworkLog = {
      ...log,
      id: Math.random().toString(36).substr(2, 9),
      timestamp: new Date()
    };
    
    // Mantener los últimos 50 logs
    this.logs.unshift(newLog);
    if (this.logs.length > 50) {
      this.logs.pop();
    }
    this.logs$.next([...this.logs]);

    // Si es un error, emitimos para que un componente global abra el modal
    if (log.isError && notifyOnError) {
      this.onError$.next(newLog);
    }
  }

  getLogs() {
    return [...this.logs];
  }

  clearLogs() {
    this.logs = [];
    this.logs$.next([]);
  }
}
