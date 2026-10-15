import { Component, Input, OnInit, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ModalController } from '@ionic/angular';
import { HabitApiService, HabitPayload, Habit } from '../../services/habit-api.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-habit-form',
  templateUrl: './habit-form.component.html',
  styleUrls: ['./habit-form.component.scss'],
  standalone: false
})
export class HabitFormComponent implements OnInit {
  @Input() habitToEdit?: Habit;

  habitForm!: FormGroup;
  private fb = inject(FormBuilder);
  private modalCtrl = inject(ModalController);
  private habitApi = inject(HabitApiService);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);
  
  isSubmitting = false;

  daysOfWeek = [
    { value: 1, label: 'Lunes' },
    { value: 2, label: 'Martes' },
    { value: 3, label: 'Miércoles' },
    { value: 4, label: 'Jueves' },
    { value: 5, label: 'Viernes' },
    { value: 6, label: 'Sábado' },
    { value: 0, label: 'Domingo' }
  ];

  colors = [
    '#3880ff', '#3dc2ff', '#5260ff', '#2dd36f', 
    '#ffc409', '#eb445a', '#92949c', '#e024a3'
  ];
  icons = [
    'star', 'fitness', 'book', 'water', 
    'bicycle', 'barbell', 'musical-notes', 'bed', 
    'restaurant', 'cafe', 'walk', 'heart'
  ];

  ngOnInit() {
    const now = new Date();
    const localDate = new Date(now.getTime() - (now.getTimezoneOffset() * 60000)).toISOString().split('T')[0];

    this.habitForm = this.fb.group({
      title: [this.habitToEdit?.title || '', [Validators.required, Validators.maxLength(50)]],
      description: [this.habitToEdit?.description || '', [Validators.maxLength(200)]],
      color: [this.habitToEdit?.color || '#3880ff', Validators.required],
      icon: [this.habitToEdit?.icon || 'star', Validators.required],
      priority: [this.habitToEdit?.priority || 'MEDIUM', Validators.required],
      type: [this.habitToEdit?.type || 'CHECK', Validators.required],
      // Mostrar en minutos en la UI
      timer_duration: [this.habitToEdit?.timer_duration ? Math.floor(this.habitToEdit.timer_duration / 60) : null],
      frequency_type: [this.habitToEdit?.frequency_type || 'DAILY', Validators.required],
      specific_days: [this.habitToEdit?.specific_days || []],
      time_of_day: [this.habitToEdit?.time_of_day || 'ANY', Validators.required],
      reminder_time: [this.habitToEdit?.reminder_time || null],
      start_date: [this.habitToEdit?.start_date || localDate, Validators.required]
    });

    // Validadores condicionales
    this.habitForm.get('type')?.valueChanges.subscribe(type => {
      const timerControl = this.habitForm.get('timer_duration');
      if (type === 'TIMER') {
        timerControl?.setValidators([Validators.required, Validators.min(1)]);
      } else {
        timerControl?.clearValidators();
      }
      timerControl?.updateValueAndValidity();
    });

    this.habitForm.get('frequency_type')?.valueChanges.subscribe(freq => {
      const daysControl = this.habitForm.get('specific_days');
      if (freq === 'SPECIFIC_DAYS') {
        daysControl?.setValidators([Validators.required]);
      } else {
        daysControl?.clearValidators();
      }
      daysControl?.updateValueAndValidity();
    });
  }

  selectColor(c: string) {
    this.habitForm.patchValue({ color: c });
  }

  selectIcon(i: string) {
    this.habitForm.patchValue({ icon: i });
  }

  cancel() {
    return this.modalCtrl.dismiss(null, 'cancel');
  }

  async save() {
    if (this.habitForm.invalid) {
      this.habitForm.markAllAsTouched();
      return;
    }

    this.isSubmitting = true;
    const formValue = this.habitForm.value;

    const payload: Omit<HabitPayload, 'user_id'> = {
      title: formValue.title,
      description: formValue.description,
      color: formValue.color,
      icon: formValue.icon,
      priority: formValue.priority,
      type: formValue.type,
      // Convertir minutos a segundos
      timer_duration: formValue.type === 'TIMER' ? formValue.timer_duration * 60 : undefined,
      frequency_type: formValue.frequency_type,
      specific_days: formValue.frequency_type === 'SPECIFIC_DAYS' ? formValue.specific_days : undefined,
      time_of_day: formValue.time_of_day,
      reminder_time: formValue.reminder_time,
      start_date: formValue.start_date
    };

    // Si es ONCE, target_date es requerido, lo igualaremos al start_date
    if (payload.frequency_type === 'ONCE') {
      payload.target_date = payload.start_date;
    }

    try {
      if (this.habitToEdit) {
        const updated = await this.habitApi.updateHabit(this.habitToEdit.id, payload);
        this.ngZone.run(() => {
          this.modalCtrl.dismiss(updated, 'update');
        });
      } else {
        const created = await this.habitApi.createHabit(payload);
        this.ngZone.run(() => {
          this.modalCtrl.dismiss(created, 'create');
        });
      }
    } catch (error) {
      Swal.fire({
        title: 'Error',
        text: HabitApiService.errorMessage(error),
        icon: 'error',
        heightAuto: false
      });
    } finally {
      this.ngZone.run(() => {
        this.isSubmitting = false;
        this.cdr.detectChanges();
      });
    }
  }
}
