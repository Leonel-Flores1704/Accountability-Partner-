import { Component, OnInit, inject, ChangeDetectorRef, NgZone } from '@angular/core';
import { Router } from '@angular/router';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { CameraSource } from '@capacitor/camera';
import Swal from 'sweetalert2';
import { UserApiService, User } from '../services/user-api.service';
import { PhotoService } from '../services/photo.service';
import { ApiConfigService } from '../services/api-config.service';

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
  private apiConfig = inject(ApiConfigService);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);

  currentUser: User | null = null;
  profileForm!: FormGroup;
  avatarUrl: string = '';
  
  // DataUrl en base64 de la nueva foto recortada/rotada, pendiente de subir
  pendingAvatarDataUrl: string = '';

  // Valores originales para detectar cambios y habilitar el botón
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
    this.pendingAvatarDataUrl = '';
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

      this.ngZone.run(async () => {
        if (this.currentUser) {
          const genderVal: 'Masculino' | 'Femenino' = (this.currentUser.gender as 'Masculino' | 'Femenino') || 'Masculino';
          let photoVal = this.currentUser.avatar_url || '';

          // Resolver URL relativa del backend a URL absoluta para cargar en el <img>
          if (photoVal && !photoVal.startsWith('data:')) {
            photoVal = await this.resolveAvatarUrl(photoVal);
          }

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
      this.avatarUrl !== this.originalValues.avatar_url ||
      !!this.pendingAvatarDataUrl
    );
  }

  setGender(gender: 'Masculino' | 'Femenino') {
    this.profileForm.patchValue({ gender });
    this.profileForm.markAsDirty();
    this.cdr.detectChanges();
  }

  /**
   * Al tocar la foto de perfil o el botón de cámara, despliega las opciones:
   * 1. Tomar foto (Cámara)
   * 2. Elegir de galería
   * 3. Quitar foto (si ya existe una)
   * 4. Cancelar
   */
  async choosePhotoSource() {
    const result = await Swal.fire({
      title: 'Foto de perfil',
      text: 'Selecciona cómo deseas actualizar tu avatar:',
      icon: 'question',
      html: `
        <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 15px;">
          <button id="swal-camera-btn" type="button" class="swal2-confirm swal2-styled" style="background-color: #053939; margin: 0; width: 100%; border-radius: 12px; font-weight: 600; padding: 12px;">
            📷 Tomar foto (Cámara)
          </button>
          <button id="swal-gallery-btn" type="button" class="swal2-confirm swal2-styled" style="background-color: #1a6b6f; margin: 0; width: 100%; border-radius: 12px; font-weight: 600; padding: 12px;">
            🖼️ Elegir de la galería
          </button>
          ${this.avatarUrl ? `
          <button id="swal-delete-btn" type="button" class="swal2-deny swal2-styled" style="background-color: #dc2626; margin: 0; width: 100%; border-radius: 12px; font-weight: 600; padding: 12px;">
            🗑️ Quitar foto
          </button>
          ` : ''}
        </div>
      `,
      showConfirmButton: false,
      showCancelButton: true,
      cancelButtonText: 'Cancelar',
      cancelButtonColor: '#64748b',
      heightAuto: false,
      didOpen: () => {
        const cameraBtn = document.getElementById('swal-camera-btn');
        const galleryBtn = document.getElementById('swal-gallery-btn');
        const deleteBtn = document.getElementById('swal-delete-btn');

        if (cameraBtn) {
          cameraBtn.addEventListener('click', () => {
            Swal.close({ isConfirmed: true, value: 'camera' });
          });
        }
        if (galleryBtn) {
          galleryBtn.addEventListener('click', () => {
            Swal.close({ isConfirmed: true, value: 'gallery' });
          });
        }
        if (deleteBtn) {
          deleteBtn.addEventListener('click', () => {
            Swal.close({ isDenied: true, value: 'delete' });
          });
        }
      }
    });

    if (result.value === 'camera') {
      await this.captureAndEditPhoto(CameraSource.Camera);
    } else if (result.value === 'gallery') {
      await this.captureAndEditPhoto(CameraSource.Photos);
    } else if (result.isDenied || result.value === 'delete') {
      this.ngZone.run(() => {
        this.avatarUrl = '';
        this.pendingAvatarDataUrl = '';
        this.profileForm.markAsDirty();
        this.cdr.detectChanges();
      });
    }
  }

  async openCamera() {
    await this.captureAndEditPhoto(CameraSource.Camera);
  }

  async openGallery() {
    await this.captureAndEditPhoto(CameraSource.Photos);
  }

  /**
   * Captura la foto y la pasa por el editor nativo (recortar/rotar).
   * Si el usuario cancela el editor o la cámara, se conserva la foto anterior sin error.
   */
  async captureAndEditPhoto(source: CameraSource) {
    try {
      const dataUrl = await this.photoService.selectAndEditPhoto(source);
      if (dataUrl) {
        this.ngZone.run(() => {
          this.avatarUrl = dataUrl;
          this.pendingAvatarDataUrl = dataUrl;
          this.profileForm.markAsDirty();
          this.cdr.detectChanges();
        });
      }
    } catch (error: any) {
      console.log('Selección/edición de foto finalizada:', error);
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

    try {
      let finalAvatarUrl = this.currentUser.avatar_url || '';

      // Caso 1: El usuario quitó su foto
      if (!this.avatarUrl) {
        finalAvatarUrl = '';
      }
      // Caso 2: El usuario editó una nueva foto -> Subir al backend
      else if (this.pendingAvatarDataUrl) {
        try {
          const updatedWithAvatar = await this.userApi.uploadAvatar(
            this.currentUser.id,
            this.pendingAvatarDataUrl
          );
          finalAvatarUrl = updatedWithAvatar.avatar_url || '';
        } catch (uploadError) {
          this.ngZone.run(() => {
            this.isSaving = false;
            this.cdr.detectChanges();
          });
          Swal.fire({
            title: 'Error al subir la foto',
            text: 'No se pudo subir tu foto de perfil. Revisa tu conexión con el servidor e intenta nuevamente.',
            icon: 'error',
            confirmButtonColor: '#053939',
            heightAuto: false
          });
          return;
        }
      }

      // Guardamos los datos del usuario (nombre, email, género y avatar_url del servidor)
      const payload: any = {
        name: formVal.name.trim(),
        email: formVal.email.trim().toLowerCase(),
        gender: formVal.gender,
        avatar_url: finalAvatarUrl
      };

      const updatedUser = await this.userApi.update(this.currentUser.id, payload);

      this.ngZone.run(async () => {
        this.currentUser = updatedUser;
        localStorage.setItem('user', JSON.stringify(updatedUser));

        // Resolver la URL completa para mostrarla en el avatar
        let avatarFromServer = updatedUser.avatar_url || '';
        if (avatarFromServer && !avatarFromServer.startsWith('data:')) {
          avatarFromServer = await this.resolveAvatarUrl(avatarFromServer);
        }
        this.avatarUrl = avatarFromServer;
        this.pendingAvatarDataUrl = '';

        this.originalValues = {
          name: updatedUser.name,
          email: updatedUser.email,
          gender: (updatedUser.gender as 'Masculino' | 'Femenino') || 'Masculino',
          avatar_url: avatarFromServer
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

  /**
   * Convierte URLs relativas del backend a URLs absolutas alcanzables por el dispositivo.
   */
  async resolveAvatarUrl(url: string): Promise<string> {
    if (!url) return '';
    if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }
    const baseUrl = await this.apiConfig.getApiUrl();
    const basePath = baseUrl.replace(/\/api\.php$/, '');
    return `${basePath}/${url.replace(/^\//, '')}`;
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
