import { isAbsolute, resolve } from 'node:path';

/**
 * Diretório raiz dos arquivos enviados (avatares e imagens de publicações).
 * Em produção, aponte UPLOADS_DIR para um volume persistente.
 */
export const getUploadsRoot = () => {
  const configured = process.env.UPLOADS_DIR?.trim();
  if (!configured) return resolve(process.cwd(), 'uploads');
  return isAbsolute(configured)
    ? configured
    : resolve(process.cwd(), configured);
};

export const getUploadsDirectory = (...segments: string[]) =>
  resolve(getUploadsRoot(), ...segments);
