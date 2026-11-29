/**
 * A doctor's profile photo is kept at its actual size, as an employee's ID picture is: the file is
 * uploaded exactly as chosen (no cropping or shrinking), so the viewer shows the real picture.
 * Round avatars show it cropped to a circle; opening it shows the whole image. The upload itself is
 * in doctorPhotoFiles.js.
 *
 *   const file = await preparePhoto(pickedFile);   // the same file, or an Error with a message to show
 */

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_ACCEPT = PHOTO_TYPES.join(',');

const MAX_FILE_BYTES = 10 * 1024 * 1024; // the file service's limit (backend/services/fileService.js)

export async function preparePhoto(file) {
  if (!PHOTO_TYPES.includes(file.type)) throw new Error('Choose a JPG, PNG or WebP image.');
  if (file.size > MAX_FILE_BYTES) throw new Error('That image is over 10 MB. Choose a smaller one.');
  return file;
}
