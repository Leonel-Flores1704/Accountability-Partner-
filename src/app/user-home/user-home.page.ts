import { Component, OnInit, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { Router } from '@angular/router';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { CameraSource } from '@capacitor/camera';
import Swal from 'sweetalert2';
import { UserApiService, User } from '../services/user-api.service';
import { PhotoService } from '../services/photo.service';

@Component({
  selector: 'app-user-home',
  templateUrl: './user-home.page.html',
  styleUrls: ['./user-home.page.scss'],
  standalone: false
})
export class UserHomePage implements OnInit {
  private router = inject(Router);
  private fb = inject(FormBuilder);
  private userApi = inject(UserApiService);
  private photoService = inject(PhotoService);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);

  currentUser: User | null = null;
  profileForm!: FormGroup;
  avatarUrl: string = '';
  
  // Valores originales para detectar cambios
  originalValues = {
    name: '',
    email: '',
    gender: 'Masculino' as 'Masculino' | 'Femenino',
    avatar_url: ''
  };

  isLoading = true;
  isSaving = false;

  ngOnInit() {
    this.initForm();
    this.loadUserData();
  }

  ionViewWillEnter() {
    this.loadUserData();
  }

  private initForm() {
    this.profileForm = this.fb.group({
      name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
      email: ['', [Validators.required, Validators.pattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/)]],
      gender: ['Masculino', [Validators.required]]
    });
  }

  async loadUserData() {
    this.isLoading = true;
    this.cdr.detectChanges();
    try {
      const stored = localStorage.getItem('user');
      let userId = 0;
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          this.currentUser = parsed;
          userId = parsed.id;
        } catch (e) {}
      }

      // Si tenemos userId, obtenemos los datos frescos de la API
      if (userId) {
        try {
          const fresh = await this.userApi.get(userId);
          this.currentUser = fresh;
          localStorage.setItem('user', JSON.stringify(fresh));
        } catch (e) {
          console.warn('Usando datos de usuario locales.');
        }
      }

      this.ngZone.run(() => {
        if (this.currentUser) {
          const genderVal: 'Masculino' | 'Femenino' = (this.currentUser.gender as 'Masculino' | 'Femenino') || 'Masculino';
          const photoVal = this.currentUser.avatar_url || '';

          this.avatarUrl = photoVal;
          this.profileForm.patchValue({
            name: this.currentUser.name || '',
            email: this.currentUser.email || '',
            gender: genderVal
          });

          this.originalValues = {
            name: this.currentUser.name || '',
            email: this.currentUser.email || '',
            gender: genderVal,
            avatar_url: photoVal
          };
        }
        this.isLoading = false;
        this.cdr.detectChanges();
      });
    } finally {
      this.ngZone.run(() => {
        this.isLoading = false;
        this.cdr.detectChanges();
      });
    }
  }

  get currentGender(): 'Masculino' | 'Femenino' {
    return this.profileForm.get('gender')?.value || 'Masculino';
  }

  get hasChanges(): boolean {
    if (!this.profileForm) return false;
    const formVal = this.profileForm.value;
    return (
      formVal.name?.trim() !== this.originalValues.name.trim() ||
      formVal.email?.trim().toLowerCase() !== this.originalValues.email.trim().toLowerCase() ||
      formVal.gender !== this.originalValues.gender ||
      this.avatarUrl !== this.originalValues.avatar_url
    );
  }

  setGender(gender: 'Masculino' | 'Femenino') {
    this.profileForm.patchValue({ gender });
    this.profileForm.markAsDirty();
    this.cdr.detectChanges();
  }

  async choosePhotoSource() {
    const result = await Swal.fire({
      title: 'Foto de perfil',
      text: 'Selecciona cómo deseas actualizar tu foto de perfil',
      icon: 'question',
      showCancelButton: true,
      showDenyButton: !!this.avatarUrl,
      confirmButtonText: 'Tomar foto (Cámara)',
      confirmButtonColor: '#053939',
      cancelButtonText: 'Cancelar',
      cancelButtonColor: '#64748b',
      denyButtonText: 'Quitar foto',
      denyButtonColor: '#dc2626',
      heightAuto: false
    });

    if (result.isConfirmed) {
      await this.capturePhoto(CameraSource.Camera);
    } else if (result.isDenied) {
      this.ngZone.run(() => {
        this.avatarUrl = '';
        this.profileForm.markAsDirty();
        this.cdr.detectChanges();
      });
    }
  }

  async openGallery() {
    await this.capturePhoto(CameraSource.Photos);
  }

  async capturePhoto(source: CameraSource) {
    try {
      const dataUrl = await this.photoService.selectOrTakePhoto(source);
      if (dataUrl) {
        this.ngZone.run(() => {
          this.avatarUrl = dataUrl;
          this.profileForm.markAsDirty();
          this.cdr.detectChanges();
        });
      }
    } catch (error) {
      // Usuario canceló la cámara o denegó permisos
      console.log('Selección de foto cancelada o error:', error);
    }
  }

  async saveChanges() {
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      Swal.fire({
        title: 'Formulario incompleto',
        text: 'Por favor, revisa que el nombre y el correo electrónico sean válidos.',
        icon: 'warning',
        confirmButtonColor: '#053939',
        heightAuto: false
      });
      return;
    }

    if (!this.currentUser) return;

    this.isSaving = true;
    this.cdr.detectChanges();
    const formVal = this.profileForm.value;

    const payload = {
      name: formVal.name.trim(),
      email: formVal.email.trim().toLowerCase(),
      gender: formVal.gender,
      avatar_url: this.avatarUrl ? this.avatarUrl : ''
    };

    try {
      const updatedUser = await this.userApi.update(this.currentUser.id, payload);
      this.ngZone.run(() => {
        this.currentUser = updatedUser;
        localStorage.setItem('user', JSON.stringify(updatedUser));

        this.originalValues = {
          name: updatedUser.name,
          email: updatedUser.email,
          gender: (updatedUser.gender as 'Masculino' | 'Femenino') || 'Masculino',
          avatar_url: updatedUser.avatar_url || ''
        };

        this.profileForm.markAsPristine();
        this.isSaving = false;
        this.cdr.detectChanges();
      });

      await Swal.fire({
        title: '¡Cambios guardados!',
        text: 'Tu información de perfil se actualizó correctamente.',
        icon: 'success',
        confirmButtonColor: '#053939',
        heightAuto: false
      });
    } catch (error) {
      this.ngZone.run(() => {
        this.isSaving = false;
        this.cdr.detectChanges();
      });
      Swal.fire({
        title: 'Error al guardar',
        text: UserApiService.errorMessage(error),
        icon: 'error',
        confirmButtonColor: '#053939',
        heightAuto: false
      });
    } finally {
      this.ngZone.run(() => {
        this.isSaving = false;
        this.cdr.detectChanges();
      });
    }
  }

  logout() {
    Swal.fire({
      title: '¿Cerrar sesión?',
      text: 'Tendrás que iniciar sesión nuevamente para acceder a tus hábitos.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, salir',
      confirmButtonColor: '#dc2626',
      cancelButtonText: 'Cancelar',
      cancelButtonColor: '#64748b',
      heightAuto: false
    }).then((res) => {
      if (res.isConfirmed) {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('user');
        this.router.navigate(['/login']);
      }
    });
  }
}
