/**
 * Imagens padrão de clube. Quando um clube não tem capa/logo, o backend
 * "cria" a imagem apontando para um asset empacotado e servido em `/assets`,
 * em vez de devolver `null`.
 */

export const DEFAULT_CLUB_COVER_PATH = '/assets/clubs/default-club-cover.png';
export const DEFAULT_CLUB_LOGO_PATH = '/assets/clubs/default-club-logo.png';

/** Constrói URL absoluta a partir de API_PUBLIC_URL; senão devolve o caminho relativo. */
export function publicAssetUrl(path: string): string {
  const base = (process.env.API_PUBLIC_URL ?? '').trim().replace(/\/$/, '');
  return base ? `${base}${path}` : path;
}

export function defaultClubCoverUrl(): string {
  return publicAssetUrl(DEFAULT_CLUB_COVER_PATH);
}

export function defaultClubLogoUrl(): string {
  return publicAssetUrl(DEFAULT_CLUB_LOGO_PATH);
}

/** Garante que capa/logo não sejam `null`, criando a imagem padrão quando ausentes. */
export function ensureClubImages<T extends { coverUrl?: string | null; logoUrl?: string | null }>(
  club: T,
): T & { coverUrl: string; logoUrl: string } {
  return {
    ...club,
    coverUrl: club.coverUrl?.trim() ? club.coverUrl : defaultClubCoverUrl(),
    logoUrl: club.logoUrl?.trim() ? club.logoUrl : defaultClubLogoUrl(),
  };
}
