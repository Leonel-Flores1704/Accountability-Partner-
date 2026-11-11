import { Injectable, inject, signal } from '@angular/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import type { Photo } from '@capacitor/camera';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { Platform } from '@ionic/angular';
import { Capacitor } from '@capacitor/core';

@Injectable({
  providedIn: 'root',
})
export class PhotoService {
  public photos = signal<UserPhoto[]>([]);

  private PHOTO_STORAGE: string = 'photos';

  private platform = inject(Platform);

  /* Use the device camera to take a photo:
  // https://capacitor.ionicframework.com/docs/apis/camera

  // Store the photo data into permanent file storage:
  // https://capacitor.ionicframework.com/docs/apis/filesystem

  // Store a reference to all photo filepaths using Storage API:
  // https://capacitor.ionicframework.com/docs/apis/storage
  */
  public async addNewToGallery() {
    // Take a photo
    const capturedPhoto = await Camera.getPhoto({
      resultType: CameraResultType.Uri, // file-based data; provides best performance
      source: CameraSource.Camera, // automatically take a new photo with the camera
      quality: 100, // highest quality (0 to 100)
    });

    const savedImageFile = await this.savePicture(capturedPhoto);

    // Add new photo to the front of the Photos signal
    this.photos.update((photos) => [savedImageFile, ...photos]);

    // Cache all photo data for future retrieval
    Preferences.set({
      key: this.PHOTO_STORAGE,
      value: JSON.stringify(this.photos()),
    });
  }

  public async selectOrTakePhoto(source: CameraSource): Promise<string> {
    try {
      const image = await Camera.getPhoto({
        quality: 85,
        allowEditing: false,
        resultType: CameraResultType.DataUrl,
        source: source,
      });
      return image.dataUrl || image.webPath || '';
    } catch {
      return '';
    }
  }

  /**
   * Flujo completo de avatar con editor nativo:
   * 1) Captura la foto (cámara o galería) como archivo URI.
   * 2) Abre el editor nativo (@capawesome/capacitor-photo-editor) con PhotoEditor.editPhoto({ path }).
   * 3) Lee el archivo editado y devuelve un DataUrl (base64) listo para preview y subida.
   *
   * Si el usuario cancela el editor o la cámara, devuelve '' para conservar la foto anterior.
   * Si la app corre en navegador (ionic serve), hace fallback a DataUrl sin editor.
   */
  public async selectAndEditPhoto(source: CameraSource): Promise<string> {
    // --- Fallback web: sin editor nativo disponible ---
    if (!Capacitor.isNativePlatform()) {
      return this.selectOrTakePhoto(source);
    }

    // --- Flujo nativo (Android) ---
    // Paso 1: Capturar foto como URI (archivo en disco)
    let photo: Photo;
    try {
      photo = await Camera.getPhoto({
        quality: 90,
        allowEditing: false,
        resultType: CameraResultType.Uri,
        source: source,
      });
    } catch (camErr) {
      // El usuario canceló la cámara o galería
      return '';
    }

    const filePath = photo.path;
    if (!filePath) {
      return this.selectOrTakePhoto(source);
    }

    // Paso 2: Abrir el editor nativo
    // El editor externo sobreescribe el archivo original in-place
    try {
      const { PhotoEditor } = await import('@capawesome/capacitor-photo-editor');
      await PhotoEditor.editPhoto({ path: filePath });
    } catch (editorError: any) {
      const msg = (editorError?.message || '').toLowerCase();
      // Si el usuario canceló el editor (botón atrás o cancelar), abortamos
      // devolviendo '' para conservar la foto anterior intacta sin mostrar error.
      if (
        msg.includes('cancel') ||
        msg.includes('user') ||
        msg.includes('canceled') ||
        msg.includes('cancelled')
      ) {
        console.log('Edición de foto cancelada por el usuario. Se conserva la foto anterior.');
        return '';
      }
      console.warn('PhotoEditor falló o no está disponible en este dispositivo:', editorError);
    }

    // Paso 3: Leer el archivo resultante (editado) como base64
    try {
      const fileData = await Filesystem.readFile({ path: filePath });
      const base64 = typeof fileData.data === 'string' ? fileData.data : '';
      if (!base64) return '';
      const mimeType = photo.format === 'png' ? 'image/png' : 'image/jpeg';
      return `data:${mimeType};base64,${base64}`;
    } catch (readError) {
      console.error('Error al leer el archivo de foto editada:', readError);
      return '';
    }
  }

  // Save picture to file on device
  private async savePicture(photo: Photo) {
    // Convert photo to base64 format, required by Filesystem API to save
    let base64Data: string | Blob;

    // "hybrid" will detect Cordova or Capacitor
    if (this.platform.is('hybrid')) {
      // Read the file into base64 format
      const file = await Filesystem.readFile({
        path: photo.path!,
      });

      base64Data = file.data;
    } else {
      base64Data = await this.base64FromPath(photo.webPath!);
    }

    // Write the file to the data directory
    const fileName = Date.now() + '.jpeg';
    const savedFile = await Filesystem.writeFile({
      path: fileName,
      data: base64Data,
      directory: Directory.Data,
    });

    if (this.platform.is('hybrid')) {
      // Display the new image by rewriting the 'file://' path to HTTP
      // Details: https://ionicframework.com/docs/building/webview#file-protocol
      return {
        filepath: savedFile.uri,
        webviewPath: Capacitor.convertFileSrc(savedFile.uri),
      };
    } else {
      // Use webPath to display the new image instead of base64 since it's
      // already loaded into memory
      return {
        filepath: fileName,
        webviewPath: photo.webPath,
      };
    }
  }

  private async base64FromPath(path: string): Promise<string> {
    const response = await fetch(path);
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject('method did not return a string');
        }
      };
      reader.readAsDataURL(blob);
    });
  }

  public async loadSaved() {
    // Retrieve cached photo array data
    const { value: photoList } = await Preferences.get({ key: this.PHOTO_STORAGE });
    const photos = (photoList ? JSON.parse(photoList) : []) as UserPhoto[];

    // If running on the web...
    if (!this.platform.is('hybrid')) {
      // Display the photo by reading into base64 format
      for (const photo of photos) {
        // Read each saved photo's data from the Filesystem
        const readFile = await Filesystem.readFile({
          path: photo.filepath,
          directory: Directory.Data,
        });

        // Web platform only: Load the photo as base64 data
        photo.webviewPath = `data:image/jpeg;base64,${readFile.data}`;
      }
    }

    this.photos.set(photos);
  }

  // Delete picture by removing it from reference data and the filesystem
  public async deletePhoto(photo: UserPhoto, position: number) {
    // Remove this photo from the Photos signal
    this.photos.update((photos) => photos.filter((_, index) => index !== position));

    // Update the cached photos by overwriting the stored value
    Preferences.set({
      key: this.PHOTO_STORAGE,
      value: JSON.stringify(this.photos()),
    });

    // delete photo file from filesystem
    const filename = photo.filepath.slice(photo.filepath.lastIndexOf('/') + 1);

    await Filesystem.deleteFile({
      path: filename,
      directory: Directory.Data,
    });
  }
}

export interface UserPhoto {
  filepath: string;
  webviewPath?: string;
}
